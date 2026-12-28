import type { AuthTelemetry, MonitoringOverview } from '../../api/monitoring'
import './telemetry.css'

const AUTH_METRICS: Array<{ key: keyof AuthTelemetry; label: string }> = [
  { key: 'sign_in_success', label: 'Đăng nhập thành công' },
  { key: 'sign_in_failure', label: 'Đăng nhập thất bại' },
  { key: 'sign_in_lockout', label: 'Tạm khóa đăng nhập' },
  { key: 'rate_limited', label: 'Bị giới hạn tần suất' },
  { key: 'registration', label: 'Đăng ký tài khoản' },
  { key: 'setup_completed', label: 'Hoàn tất thiết lập' },
  { key: 'csrf_rejected', label: 'Từ chối CSRF' },
]

interface AuthPanelProps {
  overview: MonitoringOverview
}

export default function AuthPanel({ overview }: AuthPanelProps) {
  return (
    <section
      className="monitoring-panel monitoring-auth"
      aria-labelledby="monitoring-auth-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Xác thực</p>
        <h2 id="monitoring-auth-title">Kết quả xác thực</h2>
      </div>
      <dl className="monitoring-auth-grid">
        {AUTH_METRICS.map((metric) => (
          <div
            className="monitoring-telemetry-card"
            key={metric.key}
            data-auth-event={metric.key}
          >
            <dt>{metric.label}</dt>
            <dd>{overview.auth[metric.key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
