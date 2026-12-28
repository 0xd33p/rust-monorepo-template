import type { MonitoringOverview } from '../../api/monitoring'
import { formatTimestamp, formatUptime } from '../format'

interface ServiceStatusProps {
  overview: MonitoringOverview
}

export default function ServiceStatus({ overview }: ServiceStatusProps) {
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
