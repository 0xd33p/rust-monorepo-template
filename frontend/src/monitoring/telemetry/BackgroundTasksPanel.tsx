import type {
  BackgroundTaskStatus,
  BackgroundTaskTelemetry,
  MonitoringOverview,
} from '../../api/monitoring'
import { formatTimestamp } from '../format'
import './telemetry.css'

const UNAVAILABLE = 'Chưa có dữ liệu'

const TASK_LABELS: Record<string, string> = {
  session_cleanup: 'Dọn phiên hết hạn',
}

const STATUS_LABELS: Record<BackgroundTaskStatus, string> = {
  pending: 'Đang chờ',
  healthy: 'Bình thường',
  error: 'Lỗi',
}

interface BackgroundTasksPanelProps {
  overview: MonitoringOverview
}

export default function BackgroundTasksPanel({
  overview,
}: BackgroundTasksPanelProps) {
  return (
    <section
      className="monitoring-panel monitoring-background"
      aria-labelledby="monitoring-background-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Tác vụ nền</p>
        <h2 id="monitoring-background-title">Trạng thái tác vụ nền</h2>
      </div>
      {overview.background_tasks.length === 0 ? (
        <p className="monitoring-empty">Chưa có dữ liệu tác vụ nền.</p>
      ) : (
        <div className="monitoring-task-grid">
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
    <article
      className={`monitoring-task-card monitoring-task-${task.status}`}
      data-background-task={task.name}
      data-task-status={task.status}
    >
      <header className="monitoring-task-header">
        <h3>{label}</h3>
        <span
          className={`monitoring-task-status monitoring-task-status-${task.status}`}
        >
          {STATUS_LABELS[task.status]}
        </span>
      </header>
      <dl className="monitoring-task-list">
        <div>
          <dt>Lần thành công gần nhất</dt>
          <dd>
            {task.last_success_at === null
              ? UNAVAILABLE
              : formatTimestamp(task.last_success_at)}
          </dd>
        </div>
        <div>
          <dt>Thời gian xử lý gần nhất</dt>
          <dd>
            {task.last_duration_ms === null
              ? UNAVAILABLE
              : `${task.last_duration_ms.toFixed(1)} ms`}
          </dd>
        </div>
        <div>
          <dt>Số lần lỗi liên tiếp</dt>
          <dd>{task.consecutive_failures}</dd>
        </div>
      </dl>
    </article>
  )
}
