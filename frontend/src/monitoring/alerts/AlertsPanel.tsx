import type {
  AlertSeverity,
  MonitoringAlert,
  MonitoringOverview,
} from '../../api/monitoring'
import './alerts.css'

const ALERT_LABELS: Record<AlertSeverity, string> = {
  warning: 'Cảnh báo',
  critical: 'Nghiêm trọng',
}

const TASK_LABELS: Record<string, string> = {
  session_cleanup: 'Dọn phiên hết hạn',
}

const ALERT_MESSAGES: Record<string, string> = {
  database_unavailable: 'Cơ sở dữ liệu không sẵn sàng.',
  high_5xx_rate: 'Tỷ lệ lỗi 5xx vượt 5%.',
  high_latency_p95: 'Độ trễ p95 vượt 1 giây.',
  high_database_pool_utilization:
    'Tỷ lệ sử dụng nhóm kết nối cơ sở dữ liệu đạt 80%.',
  high_process_cpu: 'CPU tiến trình đạt 80%.',
}

function taskLabel(task: string | null): string | null {
  if (task === null) {
    return null
  }
  return TASK_LABELS[task] ?? task
}

function alertMessage(alert: MonitoringAlert): string {
  if (alert.code === 'background_task_failed') {
    const task = taskLabel(alert.task)
    return task === null
      ? 'Tác vụ nền đang lỗi.'
      : `Tác vụ nền ${task} đang lỗi.`
  }
  if (alert.code === 'background_task_stale') {
    const task = taskLabel(alert.task)
    return task === null
      ? 'Tác vụ nền chưa thành công quá thời hạn cho phép.'
      : `Tác vụ nền ${task} chưa thành công quá thời hạn cho phép.`
  }
  return ALERT_MESSAGES[alert.code] ?? 'Cảnh báo giám sát cần kiểm tra.'
}

function overallState(alerts: MonitoringAlert[]): 'normal' | AlertSeverity {
  if (alerts.some((alert) => alert.severity === 'critical')) {
    return 'critical'
  }
  if (alerts.some((alert) => alert.severity === 'warning')) {
    return 'warning'
  }
  return 'normal'
}

interface AlertsPanelProps {
  overview: MonitoringOverview
}

export default function AlertsPanel({ overview }: AlertsPanelProps) {
  const alerts = overview.alerts
  const state = overallState(alerts)
  return (
    <section
      className={`monitoring-panel monitoring-alerts monitoring-alerts-${state}`}
      data-alert-state={state}
      aria-labelledby="monitoring-alerts-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Cảnh báo</p>
        <h2 id="monitoring-alerts-title">Cảnh báo hệ thống</h2>
      </div>
      {alerts.length === 0 ? (
        <div className="monitoring-alert monitoring-alert-normal">
          <span className="monitoring-alert-badge monitoring-alert-badge-normal">
            Ổn định
          </span>
          <p className="monitoring-alert-message">
            Không có cảnh báo. Hệ thống đang trong ngưỡng an toàn.
          </p>
        </div>
      ) : (
        <ul className="monitoring-alert-list">
          {alerts.map((alert) => (
            <li
              key={`${alert.code}-${alert.task ?? 'global'}`}
              className={`monitoring-alert monitoring-alert-${alert.severity}`}
              data-alert-code={alert.code}
              data-alert-severity={alert.severity}
            >
              <span
                className={`monitoring-alert-badge monitoring-alert-badge-${alert.severity}`}
              >
                {ALERT_LABELS[alert.severity]}
              </span>
              <p className="monitoring-alert-message">
                {alertMessage(alert)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
