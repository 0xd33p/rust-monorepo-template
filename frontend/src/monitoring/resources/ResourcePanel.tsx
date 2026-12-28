import type { MonitoringOverview } from '../../api/monitoring'
import './resources.css'

const UNAVAILABLE = 'Không có dữ liệu'

interface ResourcePanelProps {
  overview: MonitoringOverview
}

export default function ResourcePanel({ overview }: ResourcePanelProps) {
  const { process, database } = overview
  const pool = database.pool
  const poolUsage =
    pool !== null && pool.max > 0 ? (pool.active / pool.max) * 100 : null
  const meterValue = Math.round(Math.min(100, Math.max(0, poolUsage ?? 0)))

  return (
    <section
      className="monitoring-panel monitoring-resources"
      aria-labelledby="monitoring-resources-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Tài nguyên hệ thống</p>
        <h2 id="monitoring-resources-title">Tiến trình và cơ sở dữ liệu</h2>
      </div>
      <div className="monitoring-resource-grid">
        <article className="monitoring-resource-card">
          <h3>Tiến trình máy chủ</h3>
          <dl className="monitoring-resource-list">
            <div>
              <dt>CPU tiến trình</dt>
              <dd>
                {formatOptional(process.cpu_percent, (value) =>
                  `${value.toFixed(1)}%`,
                )}
              </dd>
            </div>
            <div>
              <dt>Bộ nhớ thường trú</dt>
              <dd>
                {formatOptional(process.resident_memory_bytes, formatBytes)}
              </dd>
            </div>
            <div>
              <dt>Số luồng</dt>
              <dd>{formatOptional(process.threads, String)}</dd>
            </div>
            <div>
              <dt>Tệp đang mở</dt>
              <dd>{formatOptional(process.open_fds, String)}</dd>
            </div>
          </dl>
        </article>
        <article className="monitoring-resource-card">
          <h3>Nhóm kết nối cơ sở dữ liệu</h3>
          {pool === null ? (
            <p className="monitoring-empty">{UNAVAILABLE}</p>
          ) : (
            <>
              <dl className="monitoring-resource-list">
                <div>
                  <dt>Tỷ lệ sử dụng nhóm kết nối</dt>
                  <dd>
                    {formatOptional(poolUsage, (value) => `${value.toFixed(1)}%`)}
                  </dd>
                </div>
                <div>
                  <dt>Kết nối đang hoạt động</dt>
                  <dd>{pool.active}</dd>
                </div>
                <div>
                  <dt>Kết nối đang rảnh</dt>
                  <dd>{pool.idle}</dd>
                </div>
                <div>
                  <dt>Kết nối tối đa</dt>
                  <dd>{pool.max}</dd>
                </div>
              </dl>
              <div
                className="monitoring-pool-meter"
                role="progressbar"
                aria-label="Tỷ lệ sử dụng nhóm kết nối"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={meterValue}
              >
                <span style={{ width: `${meterValue}%` }} />
              </div>
            </>
          )}
        </article>
      </div>
    </section>
  )
}

function formatOptional(
  value: number | null,
  format: (value: number) => string,
): string {
  return value === null ? UNAVAILABLE : format(value)
}

function formatBytes(bytes: number): string {
  const safe = Math.max(0, bytes)
  if (safe < 1024) {
    return `${Math.round(safe)} B`
  }
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = safe / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`
}
