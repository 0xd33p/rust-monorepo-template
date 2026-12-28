import type { MonitoringOverview, MonitoringWindow } from '../../api/monitoring'
import LineChart, { type ChartSeries } from './LineChart'
import './charts.css'

const EMPTY_MESSAGE = 'Chưa có dữ liệu biểu đồ.'

const WINDOW_DURATION_MS: Record<MonitoringWindow, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
}

const COLORS = {
  traffic: '#1c6b45',
  p50: '#2563eb',
  p95: '#d97706',
  p99: '#b91c1c',
  cpu: '#7c3aed',
  memory: '#0f766e',
  pool: '#2563eb',
}

interface ChartsPanelProps {
  overview: MonitoringOverview
}

export default function ChartsPanel({ overview }: ChartsPanelProps) {
  const points = overview.series
  const timestamps = points.map((point) => point.timestamp)
  const parsedEnd = Date.parse(overview.collected_at)
  const lastPoint = points.length > 0 ? points[points.length - 1] : null
  const parsedLast = lastPoint === null ? Number.NaN : Date.parse(lastPoint.timestamp)
  const endMs = Number.isFinite(parsedEnd)
    ? parsedEnd
    : Number.isFinite(parsedLast)
      ? parsedLast
      : 0
  const rangeEnd = new Date(endMs).toISOString()
  const rangeStart = new Date(
    endMs - WINDOW_DURATION_MS[overview.window],
  ).toISOString()

  const traffic: ChartSeries[] = [
    {
      label: 'Yêu cầu/giây',
      color: COLORS.traffic,
      values: points.map((point) => point.request_rate),
    },
  ]
  const latency: ChartSeries[] = [
    {
      label: 'p50',
      color: COLORS.p50,
      values: points.map((point) => point.latency_ms.p50),
    },
    {
      label: 'p95',
      color: COLORS.p95,
      dash: '7 4',
      values: points.map((point) => point.latency_ms.p95),
    },
    {
      label: 'p99',
      color: COLORS.p99,
      dash: '2 3',
      values: points.map((point) => point.latency_ms.p99),
    },
  ]
  const cpu: ChartSeries[] = [
    {
      label: 'CPU',
      color: COLORS.cpu,
      values: points.map((point) => point.cpu_percent),
    },
  ]
  const memory: ChartSeries[] = [
    {
      label: 'Bộ nhớ',
      color: COLORS.memory,
      values: points.map((point) =>
        point.resident_memory_bytes === null
          ? null
          : point.resident_memory_bytes / (1024 * 1024),
      ),
    },
  ]
  const pool: ChartSeries[] = [
    {
      label: 'Nhóm kết nối',
      color: COLORS.pool,
      values: points.map((point) =>
        point.pool_utilization === null ? null : point.pool_utilization * 100,
      ),
    },
  ]

  return (
    <section
      className="monitoring-panel monitoring-charts"
      aria-labelledby="monitoring-charts-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Theo thời gian</p>
        <h2 id="monitoring-charts-title">Biểu đồ theo thời gian</h2>
      </div>
      <div className="monitoring-chart-grid">
        <LineChart
          id="traffic"
          title="Lưu lượng yêu cầu"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={traffic}
          formatValue={(value) => `${value.toFixed(2)}/s`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <LineChart
          id="latency"
          title="Độ trễ theo phân vị"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={latency}
          formatValue={(value) => `${value.toFixed(1)} ms`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <LineChart
          id="cpu"
          title="CPU tiến trình"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={cpu}
          formatValue={(value) => `${value.toFixed(1)}%`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <LineChart
          id="memory"
          title="Bộ nhớ thường trú"
          timestamps={timestamps}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          series={memory}
          formatValue={(value) => `${value.toFixed(1)} MB`}
          emptyMessage={EMPTY_MESSAGE}
        />
        <LineChart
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
