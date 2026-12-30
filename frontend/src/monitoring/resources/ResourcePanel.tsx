import { Card, CardContent, CardHeader } from '@/components/ui/card'
import type { MonitoringOverview } from '../../api/monitoring'
import { formatBytes } from '../format'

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
      aria-labelledby="monitoring-resources-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Tài nguyên hệ thống
        </p>
        <h2
          id="monitoring-resources-title"
          className="text-xl font-semibold tracking-tight"
        >
          Tiến trình và cơ sở dữ liệu
        </h2>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <h3 className="text-base font-medium">Tiến trình máy chủ</h3>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <dt className="text-sm text-muted-foreground">
                  CPU tiến trình
                </dt>
                <dd
                  data-resource-value
                  className="text-sm font-medium break-words"
                >
                  {formatOptional(process.cpu_percent, (value) =>
                    `${value.toFixed(1)}%`,
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <dt className="text-sm text-muted-foreground">
                  Bộ nhớ thường trú
                </dt>
                <dd
                  data-resource-value
                  className="text-sm font-medium break-words"
                >
                  {formatOptional(process.resident_memory_bytes, formatBytes)}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <dt className="text-sm text-muted-foreground">Số luồng</dt>
                <dd
                  data-resource-value
                  className="text-sm font-medium break-words"
                >
                  {formatOptional(process.threads, String)}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <dt className="text-sm text-muted-foreground">Tệp đang mở</dt>
                <dd
                  data-resource-value
                  className="text-sm font-medium break-words"
                >
                  {formatOptional(process.open_fds, String)}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <h3 className="text-base font-medium">
              Nhóm kết nối cơ sở dữ liệu
            </h3>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {pool === null ? (
              <p className="text-sm text-muted-foreground">{UNAVAILABLE}</p>
            ) : (
              <>
                <dl className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <dt className="text-sm text-muted-foreground">
                      Tỷ lệ sử dụng nhóm kết nối
                    </dt>
                    <dd
                      data-resource-value
                      className="text-sm font-medium break-words"
                    >
                      {formatOptional(
                        poolUsage,
                        (value) => `${value.toFixed(1)}%`,
                      )}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <dt className="text-sm text-muted-foreground">
                      Kết nối đang hoạt động
                    </dt>
                    <dd
                      data-resource-value
                      className="text-sm font-medium break-words"
                    >
                      {pool.active}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <dt className="text-sm text-muted-foreground">
                      Kết nối đang rảnh
                    </dt>
                    <dd
                      data-resource-value
                      className="text-sm font-medium break-words"
                    >
                      {pool.idle}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <dt className="text-sm text-muted-foreground">
                      Kết nối tối đa
                    </dt>
                    <dd
                      data-resource-value
                      className="text-sm font-medium break-words"
                    >
                      {pool.max}
                    </dd>
                  </div>
                </dl>
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label="Tỷ lệ sử dụng nhóm kết nối"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={meterValue}
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${meterValue}%` }}
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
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
