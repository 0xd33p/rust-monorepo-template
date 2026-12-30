import { Card, CardContent } from '@/components/ui/card'
import type { MonitoringOverview } from '../../api/monitoring'
import { formatTimestamp, formatUptime } from '../format'

interface ServiceStatusProps {
  overview: MonitoringOverview
}

export default function ServiceStatus({ overview }: ServiceStatusProps) {
  const { service } = overview
  return (
    <Card role="region" aria-labelledby="monitoring-status-title">
      <CardContent className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Trạng thái hệ thống
          </p>
          <h2
            id="monitoring-status-title"
            className="text-xl font-semibold tracking-tight"
          >
            {service.status === 'ok'
              ? 'Hệ thống ổn định'
              : 'Hệ thống đang suy giảm'}
          </h2>
          <p className="text-sm text-muted-foreground">
            Cập nhật lần cuối:{' '}
            <time dateTime={overview.collected_at}>
              {formatTimestamp(overview.collected_at)}
            </time>
          </p>
        </div>
        <dl className="grid w-full grid-cols-1 gap-4 sm:w-auto sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Phiên bản
            </dt>
            <dd className="text-base font-medium">{service.version}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Thời gian hoạt động
            </dt>
            <dd className="text-base font-medium">
              {formatUptime(service.uptime_seconds)}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Cơ sở dữ liệu
            </dt>
            <dd className="text-base font-medium">
              {service.database_ready ? 'Sẵn sàng' : 'Không sẵn sàng'}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
