import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type {
  AlertSeverity,
  MonitoringAlert,
  MonitoringOverview,
} from '../../api/monitoring'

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

const STATE_STYLES = {
  normal: 'border-emerald-600/30 bg-emerald-50/50 dark:bg-emerald-950/20',
  warning: 'border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20',
  critical: 'border-red-500/40 bg-red-50/60 dark:bg-red-950/20',
} as const

const BADGE_STYLES = {
  normal:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-100',
  warning:
    'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
} as const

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
    <Card
      data-alert-state={state}
      role="region"
      aria-labelledby="monitoring-alerts-title"
      className={`border ${STATE_STYLES[state]}`}
    >
      <CardHeader>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Cảnh báo
        </p>
        <CardTitle
          id="monitoring-alerts-title"
          role="heading"
          aria-level={2}
          className="text-xl font-semibold"
        >
          Cảnh báo hệ thống
        </CardTitle>
      </CardHeader>
      <CardContent>
        {alerts.length === 0 ? (
          <div className="flex flex-wrap items-start gap-3 rounded-lg border bg-background/80 p-3">
            <Badge variant="secondary" className={BADGE_STYLES.normal}>
              Ổn định
            </Badge>
            <p className="flex-1 text-sm font-medium break-words">
              Không có cảnh báo. Hệ thống đang trong ngưỡng an toàn.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {alerts.map((alert) => (
              <li
                key={`${alert.code}-${alert.task ?? 'global'}`}
                className="flex flex-wrap items-start gap-3 rounded-lg border bg-background/80 p-3"
                data-alert-code={alert.code}
                data-alert-severity={alert.severity}
              >
                <Badge
                  variant={
                    alert.severity === 'critical' ? 'destructive' : 'secondary'
                  }
                  className={
                    alert.severity === 'critical'
                      ? undefined
                      : BADGE_STYLES.warning
                  }
                >
                  {ALERT_LABELS[alert.severity]}
                </Badge>
                <p className="flex-1 text-sm font-medium break-words">
                  {alertMessage(alert)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
