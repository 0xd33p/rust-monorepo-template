import { useState, useSyncExternalStore } from 'react'
import {
  fetchMonitoringOverview,
  type MonitoringWindow,
} from '../api/monitoring'
import AlertsPanel from './alerts/AlertsPanel'
import ChartsPanel from './charts/ChartsPanel'
import DatabaseOperationsPanel from './database/DatabaseOperationsPanel'
import EndpointTable from './endpoints/EndpointTable'
import KpiCards from './kpis/KpiCards'
import { MonitoringPoller } from './poller'
import ResourcePanel from './resources/ResourcePanel'
import ServiceStatus from './status/ServiceStatus'
import AuthPanel from './telemetry/AuthPanel'
import BackgroundTasksPanel from './telemetry/BackgroundTasksPanel'
import './monitoring.css'

const WINDOW_OPTIONS: Array<{ value: MonitoringWindow; label: string }> = [
  { value: '5m', label: '5 phút' },
  { value: '15m', label: '15 phút' },
  { value: '1h', label: '1 giờ' },
]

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
            <div
              className="monitoring-window-selector"
              role="group"
              aria-label="Khoảng thời gian"
            >
              {WINDOW_OPTIONS.map((option) => {
                const active = snapshot.window === option.value
                return (
                  <button
                    type="button"
                    key={option.value}
                    className={
                      active
                        ? 'monitoring-window-button monitoring-window-button-active'
                        : 'monitoring-window-button'
                    }
                    onClick={() => poller.setWindow(option.value)}
                    aria-pressed={active}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => (snapshot.paused ? poller.resume() : poller.pause())}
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
            <ServiceStatus overview={overview} />
            <AlertsPanel overview={overview} />
            <KpiCards overview={overview} />
            <ChartsPanel overview={overview} />
            <ResourcePanel overview={overview} />
            <DatabaseOperationsPanel overview={overview} />
            <AuthPanel overview={overview} />
            <BackgroundTasksPanel overview={overview} />
            <EndpointTable overview={overview} />
          </>
        )}
      </div>
    </main>
  )
}
