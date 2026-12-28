import { useState, useSyncExternalStore } from 'react'
import {
  fetchMonitoringOverview,
  type MonitoringOverview,
} from '../api/monitoring'
import { MonitoringPoller } from './poller'
import './monitoring.css'

interface MonitoringScreenProps {
  onSessionExpired: () => void
}

export default function MonitoringScreen({
  onSessionExpired,
}: MonitoringScreenProps) {
  const [poller] = useState(
    () => new MonitoringPoller(fetchMonitoringOverview, onSessionExpired),
  )
  const snapshot = useSyncExternalStore(
    poller.subscribe,
    poller.getSnapshot,
    poller.getSnapshot,
  )
  const overview = snapshot.overview

  return (
    <main className="monitoring-main">
      <div className="monitoring-layout">
        <header className="monitoring-header">
          <div>
            <p className="eyebrow">Hiệu năng hệ thống</p>
            <h1>Giám sát</h1>
            <p className="monitoring-lede">
              Tự động làm mới mỗi 5 giây. Tạm dừng khi cần xem lại số liệu.
            </p>
          </div>
          <div className="monitoring-controls">
            <button
              type="button"
              className="secondary-button"
              onClick={() => (snapshot.paused ? poller.resume() : poller.pause())}
              aria-pressed={snapshot.paused}
            >
              {snapshot.paused
                ? 'Tiếp tục tự động làm mới'
                : 'Tạm dừng tự động làm mới'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={poller.retry}
            >
              Làm mới ngay
            </button>
          </div>
        </header>

        {overview === null && snapshot.status === 'loading' && (
          <section className="monitoring-panel monitoring-state" role="status">
            Đang tải dữ liệu giám sát…
          </section>
        )}

        {overview === null && snapshot.status === 'error' && (
          <section className="monitoring-panel monitoring-state" role="alert">
            <h2>Không thể tải dữ liệu giám sát</h2>
            <p>{snapshot.error ?? 'Đã xảy ra lỗi. Vui lòng thử lại.'}</p>
            <button type="button" className="primary-button" onClick={poller.retry}>
              Thử lại
            </button>
          </section>
        )}

        {overview !== null && (
          <>
            {snapshot.stale && (
              <p className="monitoring-stale" role="status">
                Dữ liệu có thể đã cũ. Không thể làm mới lúc này
                {snapshot.error ? `: ${snapshot.error}` : '.'}
              </p>
            )}
            <ServiceOverview overview={overview} />
            <KpiCards overview={overview} />
            <EndpointTable overview={overview} />
          </>
        )}
      </div>
    </main>
  )
}

function ServiceOverview({ overview }: { overview: MonitoringOverview }) {
  const { service } = overview
  return (
    <section
      className="monitoring-panel monitoring-status"
      aria-labelledby="monitoring-status-title"
    >
      <div className="monitoring-status-copy">
        <p className="eyebrow">Trạng thái hệ thống</p>
        <h2 id="monitoring-status-title">
          {service.status === 'ok'
            ? 'Hệ thống ổn định'
            : 'Hệ thống đang suy giảm'}
        </h2>
        <p className="monitoring-updated">
          Cập nhật lần cuối:{' '}
          <time dateTime={overview.collected_at}>
            {formatTimestamp(overview.collected_at)}
          </time>
        </p>
      </div>
      <dl className="monitoring-facts">
        <div>
          <dt>Phiên bản</dt>
          <dd>{service.version}</dd>
        </div>
        <div>
          <dt>Thời gian hoạt động</dt>
          <dd>{formatUptime(service.uptime_seconds)}</dd>
        </div>
        <div>
          <dt>Cơ sở dữ liệu</dt>
          <dd>{service.database_ready ? 'Sẵn sàng' : 'Không sẵn sàng'}</dd>
        </div>
      </dl>
    </section>
  )
}

function KpiCards({ overview }: { overview: MonitoringOverview }) {
  const { http } = overview
  const cards = [
    {
      label: 'Tốc độ yêu cầu',
      value: `${http.request_rate.toFixed(2)} yêu cầu/giây`,
    },
    {
      label: 'Độ trễ p50',
      value: `${http.latency_ms.p50.toFixed(1)} ms`,
    },
    {
      label: 'Độ trễ p95',
      value: `${http.latency_ms.p95.toFixed(1)} ms`,
    },
    {
      label: 'Độ trễ p99',
      value: `${http.latency_ms.p99.toFixed(1)} ms`,
    },
    {
      label: 'Tỷ lệ lỗi 5xx',
      value: `${(http.rate_5xx * 100).toFixed(2)}%`,
    },
    {
      label: 'Yêu cầu đang xử lý',
      value: `${http.in_flight_requests}`,
    },
    {
      label: 'Số yêu cầu bị giới hạn 429',
      value: `${http.count_429}`,
    },
  ]

  return (
    <section className="monitoring-kpi-grid" aria-label="Chỉ số hiệu năng">
      {cards.map((card) => (
        <article className="monitoring-kpi" key={card.label}>
          <p className="monitoring-kpi-label">{card.label}</p>
          <p className="monitoring-kpi-value">{card.value}</p>
        </article>
      ))}
    </section>
  )
}

function EndpointTable({ overview }: { overview: MonitoringOverview }) {
  return (
    <section
      className="monitoring-panel monitoring-endpoints"
      aria-labelledby="monitoring-endpoints-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Theo điểm cuối</p>
        <h2 id="monitoring-endpoints-title">Hiệu năng theo điểm cuối</h2>
      </div>
      {overview.endpoints.length === 0 ? (
        <p className="monitoring-empty">
          Chưa có dữ liệu hiệu năng theo điểm cuối.
        </p>
      ) : (
        <div className="monitoring-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Phương thức</th>
                <th scope="col">Đường dẫn</th>
                <th scope="col">Số yêu cầu</th>
                <th scope="col">Độ trễ p95</th>
                <th scope="col">Tỷ lệ 5xx</th>
                <th scope="col">Số yêu cầu 429</th>
              </tr>
            </thead>
            <tbody>
              {overview.endpoints.map((endpoint) => (
                <tr key={`${endpoint.method}-${endpoint.route}`}>
                  <td>
                    <span className="monitoring-method">{endpoint.method}</span>
                  </td>
                  <td>
                    <code>{endpoint.route}</code>
                  </td>
                  <td>{endpoint.requests}</td>
                  <td>{endpoint.p95_latency_ms.toFixed(1)} ms</td>
                  <td>{(endpoint.rate_5xx * 100).toFixed(2)}%</td>
                  <td>{endpoint.count_429}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remaining = total % 60
  if (hours > 0) {
    return `${hours} giờ ${minutes} phút`
  }
  if (minutes > 0) {
    return `${minutes} phút ${remaining} giây`
  }
  return `${remaining} giây`
}
