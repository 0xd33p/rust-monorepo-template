import { Card, CardContent } from '@/components/ui/card'
import type { AuthTelemetry, MonitoringOverview } from '../../api/monitoring'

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
      aria-labelledby="monitoring-auth-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Xác thực
        </p>
        <h2
          id="monitoring-auth-title"
          className="text-xl font-semibold tracking-tight"
        >
          Kết quả xác thực
        </h2>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        {AUTH_METRICS.map((metric) => (
          <div key={metric.key} data-auth-event={metric.key}>
            <Card size="sm" className="h-full">
              <CardContent className="flex flex-col gap-2">
                <dt className="text-xs font-medium text-muted-foreground">
                  {metric.label}
                </dt>
                <dd className="text-lg font-semibold tracking-tight break-words">
                  {overview.auth[metric.key]}
                </dd>
              </CardContent>
            </Card>
          </div>
        ))}
      </dl>
    </section>
  )
}
