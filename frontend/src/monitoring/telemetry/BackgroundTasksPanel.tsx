import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardHeader,
} from '@/components/ui/card'
import type {
  BackgroundTaskStatus,
  BackgroundTaskTelemetry,
  MonitoringOverview,
} from '../../api/monitoring'
import { formatTimestamp } from '../format'

const UNAVAILABLE = 'Chưa có dữ liệu'

const TASK_LABELS: Record<string, string> = {
  session_cleanup: 'Dọn phiên hết hạn',
}

const STATUS_LABELS: Record<BackgroundTaskStatus, string> = {
  pending: 'Đang chờ',
  healthy: 'Bình thường',
  error: 'Lỗi',
}

const STATUS_BORDER: Record<BackgroundTaskStatus, string> = {
  pending: 'border-l-amber-500',
  healthy: 'border-l-emerald-600',
  error: 'border-l-red-600',
}

const STATUS_BADGE: Record<BackgroundTaskStatus, string | undefined> = {
  pending:
    'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
  healthy:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-100',
  error: undefined,
}

interface BackgroundTasksPanelProps {
  overview: MonitoringOverview
}

export default function BackgroundTasksPanel({
  overview,
}: BackgroundTasksPanelProps) {
  return (
    <section
      aria-labelledby="monitoring-background-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Tác vụ nền
        </p>
        <h2
          id="monitoring-background-title"
          className="text-xl font-semibold tracking-tight"
        >
          Trạng thái tác vụ nền
        </h2>
      </div>
      {overview.background_tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Chưa có dữ liệu tác vụ nền.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {overview.background_tasks.map((task) => (
            <TaskCard key={task.name} task={task} />
          ))}
        </div>
      )}
    </section>
  )
}

function TaskCard({ task }: { task: BackgroundTaskTelemetry }) {
  const label = TASK_LABELS[task.name] ?? task.name
  return (
    <Card
      size="sm"
      data-background-task={task.name}
      data-task-status={task.status}
      className={`border-l-4 ${STATUS_BORDER[task.status]}`}
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-medium">{label}</h3>
          <Badge
            variant={task.status === 'error' ? 'destructive' : 'secondary'}
            className={STATUS_BADGE[task.status]}
          >
            {STATUS_LABELS[task.status]}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt className="text-sm text-muted-foreground">
              Lần thành công gần nhất
            </dt>
            <dd className="text-sm font-medium break-words">
              {task.last_success_at === null
                ? UNAVAILABLE
                : formatTimestamp(task.last_success_at)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt className="text-sm text-muted-foreground">
              Thời gian xử lý gần nhất
            </dt>
            <dd className="text-sm font-medium break-words">
              {task.last_duration_ms === null
                ? UNAVAILABLE
                : `${task.last_duration_ms.toFixed(1)} ms`}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt className="text-sm text-muted-foreground">
              Số lần lỗi liên tiếp
            </dt>
            <dd className="text-sm font-medium break-words">
              {task.consecutive_failures}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
