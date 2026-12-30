import { Card, CardContent } from '@/components/ui/card'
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
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-muted-foreground">
        Cửa sổ: {formatWindow(overview.window)}
      </p>
      <section
        aria-label="Chỉ số hiệu năng"
        className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3"
      >
        {cards.map((card) => (
          <Card key={card.label} size="sm">
            <CardContent className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                {card.label}
              </p>
              <p className="text-lg font-semibold tracking-tight break-words">
                {card.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  )
}
