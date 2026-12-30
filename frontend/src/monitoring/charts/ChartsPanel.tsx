import type { MonitoringOverview, MonitoringWindow } from '../../api/monitoring'
import TimeSeriesChart, { type ChartSeries } from './TimeSeriesChart'

const EMPTY_MESSAGE = 'Chưa có dữ liệu biểu đồ.'

const WINDOW_DURATION_MS: Record<MonitoringWindow, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
}

interface ChartsPanelProps {
  overview: MonitoringOverview
}

export default function ChartsPanel({ overview }: ChartsPanelProps) {
  const points = overview.series
  const timestamps = points.map((point) => point.timestamp)
  const parsedEnd = Date.parse(overview.collected_at)
  const lastPoint = points.length > 0 ? points[points.length - 1] : null
  const parsedLast =
    lastPoint === null ? Number.NaN : Date.parse(lastPoint.timestamp)
  const rangeEnd = Number.isFinite(parsedEnd)
    ? parsedEnd
    : Number.isFinite(parsedLast)
      ? parsedLast
      : 0
  const rangeStart = rangeEnd - WINDOW_DURATION_MS[overview.window]

  const traffic: ChartSeries[] = [
    {
      key: 'value',
      label: 'Yêu cầu/giây',
      color: 'var(--chart-2)',
      values: points.map((point) => point.request_rate),
    },
  ]
  const latency: ChartSeries[] = [
    {
      key: 'p50',
      label: 'p50',
      color: 'var(--chart-2)',
      values: points.map((point) => point.latency_ms.p50),
    },
    {
      key: 'p95',
      label: 'p95',
      color: 'var(--chart-3)',
      dash: '7 4',
      values: points.map((point) => point.latency_ms.p95),
    },
    {
      key: 'p99',
      label: 'p99',
      color: 'var(--chart-4)',
      dash: '2 3',
      values: points.map((point) => point.latency_ms.p99),
    },
  ]
  const cpu: ChartSeries[] = [
    {
      key: 'value',
      label: 'CPU',
      color: 'var(--chart-3)',
      values: points.map((point) => point.cpu_percent),
    },
  ]
  const memory: ChartSeries[] = [
    {
      key: 'value',
      label: 'Bộ nhớ',
      color: 'var(--chart-4)',
      values: points.map((point) =>
        point.resident_memory_bytes === null
          ? null
          : point.resident_memory_bytes / (1024 * 1024),
      ),
    },
  ]
  const pool: ChartSeries[] = [
    {
      key: 'value',
      label: 'Nhóm kết nối',
      color: 'var(--chart-5)',
      values: points.map((point) =>
        point.pool_utilization === null ? null : point.pool_utilization * 100,
      ),
    },
  ]

  return (
    <section
      aria-labelledby="monitoring-charts-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Theo thời gian
        </p>
        <h2
          id="monitoring-charts-title"
          className="text-xl font-semibold tracking-tight"
        >
          Biểu đồ theo thời gian
        </h2>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <TimeSeriesChart
          id="traffic"
          title="Lưu lượng yêu cầu"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={traffic}
          formatValue={(value) => `${value.toFixed(2)}/s`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <TimeSeriesChart
          id="latency"
          title="Độ trễ theo phân vị"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={latency}
          formatValue={(value) => `${value.toFixed(1)} ms`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <TimeSeriesChart
          id="cpu"
          title="CPU tiến trình"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={cpu}
          formatValue={(value) => `${value.toFixed(1)}%`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <TimeSeriesChart
          id="memory"
          title="Bộ nhớ thường trú"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={memory}
          formatValue={(value) => `${value.toFixed(1)} MB`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <TimeSeriesChart
          id="pool"
          title="Tỷ lệ sử dụng nhóm kết nối"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={pool}
          formatValue={(value) => `${value.toFixed(1)}%`}
          emptyMessage={EMPTY_MESSAGE}
        />
      </div>
    </section>
  )
}
