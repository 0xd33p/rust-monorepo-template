import type { MonitoringOverview } from '../../api/monitoring'
import { formatWindow } from '../format'

interface KpiCardsProps {
  overview: MonitoringOverview
}

export default function KpiCards({ overview }: KpiCardsProps) {
  const windowKpis = overview.window_kpis
  const cards = [
    {
      label: 'Tốc độ yêu cầu',
      value: `${windowKpis.request_rate.toFixed(2)} yêu cầu/giây`,
    },
    {
      label: 'Độ trễ p50',
      value: `${windowKpis.latency_ms.p50.toFixed(1)} ms`,
    },
    {
      label: 'Độ trễ p95',
      value: `${windowKpis.latency_ms.p95.toFixed(1)} ms`,
    },
    {
      label: 'Độ trễ p99',
      value: `${windowKpis.latency_ms.p99.toFixed(1)} ms`,
    },
    {
      label: 'Tỷ lệ lỗi 5xx',
      value: `${(windowKpis.rate_5xx * 100).toFixed(2)}%`,
    },
    {
      label: 'Yêu cầu đang xử lý',
      value: `${windowKpis.in_flight_requests}`,
    },
    {
      label: 'Số yêu cầu bị giới hạn 429',
      value: `${windowKpis.count_429}`,
    },
  ]

  return (
    <div className="monitoring-kpi-block">
      <p className="monitoring-kpi-window">
        Cửa sổ: {formatWindow(overview.window)}
      </p>
      <section className="monitoring-kpi-grid" aria-label="Chỉ số hiệu năng">
        {cards.map((card) => (
          <article className="monitoring-kpi" key={card.label}>
            <p className="monitoring-kpi-label">{card.label}</p>
            <p className="monitoring-kpi-value">{card.value}</p>
          </article>
        ))}
      </section>
    </div>
  )
}
