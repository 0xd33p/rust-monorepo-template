import { formatChartTime } from '../format'

export interface ChartSeries {
  label: string
  color: string
  dash?: string
  values: (number | null)[]
}

interface LineChartProps {
  id: string
  title: string
  timestamps: string[]
  rangeStart: string
  rangeEnd: string
  series: ChartSeries[]
  formatValue: (value: number) => string
  emptyMessage: string
}

const WIDTH = 340
const HEIGHT = 200
const LEFT = 64
const RIGHT = 12
const TOP = 14
const BOTTOM = 30
const INNER_WIDTH = WIDTH - LEFT - RIGHT
const INNER_HEIGHT = HEIGHT - TOP - BOTTOM

function latestValue(values: (number | null)[]): number | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index]
    if (value !== null && Number.isFinite(value)) {
      return value
    }
  }
  return null
}

export default function LineChart({
  id,
  title,
  timestamps,
  rangeStart,
  rangeEnd,
  series,
  formatValue,
  emptyMessage,
}: LineChartProps) {
  const finiteValues = series.flatMap((entry) =>
    entry.values.filter(
      (value): value is number => value !== null && Number.isFinite(value),
    ),
  )
  const hasData = finiteValues.length > 0 && timestamps.length > 0
  const maxValue = hasData ? Math.max(...finiteValues) : 0
  const scaleMax = maxValue > 0 ? maxValue : 1
  const startMs = Date.parse(rangeStart)
  const endMs = Date.parse(rangeEnd)
  const hasRange =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs

  const xPosition = (index: number): number => {
    if (hasRange) {
      const timestamp = Date.parse(timestamps[index] ?? '')
      if (Number.isFinite(timestamp)) {
        const ratio = Math.min(1, Math.max(0, (timestamp - startMs) / (endMs - startMs)))
        return LEFT + ratio * INNER_WIDTH
      }
    }
    if (timestamps.length <= 1) {
      return LEFT + INNER_WIDTH / 2
    }
    return LEFT + (index / (timestamps.length - 1)) * INNER_WIDTH
  }

  const yPosition = (value: number): number => {
    const clamped = Math.min(scaleMax, Math.max(0, value))
    return TOP + INNER_HEIGHT - (clamped / scaleMax) * INNER_HEIGHT
  }

  const pathFor = (values: (number | null)[]): string => {
    const parts: string[] = []
    let penUp = true
    values.forEach((value, index) => {
      if (value === null || !Number.isFinite(value)) {
        penUp = true
        return
      }
      const command = penUp ? 'M' : 'L'
      parts.push(
        `${command} ${xPosition(index).toFixed(1)} ${yPosition(value).toFixed(1)}`,
      )
      penUp = false
    })
    return parts.join(' ')
  }

  const axisTicks = hasRange
    ? [
        {
          x: LEFT,
          label: formatChartTime(rangeStart),
          anchor: 'start' as const,
        },
        {
          x: LEFT + INNER_WIDTH / 2,
          label: formatChartTime(new Date((startMs + endMs) / 2).toISOString()),
          anchor: 'middle' as const,
        },
        {
          x: LEFT + INNER_WIDTH,
          label: formatChartTime(rangeEnd),
          anchor: 'end' as const,
        },
      ]
    : timestamps.length > 0
      ? [
          {
            x: xPosition(0),
            label: formatChartTime(timestamps[0]),
            anchor: 'start' as const,
          },
          {
            x: xPosition(timestamps.length - 1),
            label: formatChartTime(timestamps[timestamps.length - 1]),
            anchor: 'end' as const,
          },
        ]
      : []

  return (
    <article className="monitoring-chart-card" data-chart={id}>
      <h3>{title}</h3>
      {hasData ? (
        <>
          <svg
            className="monitoring-chart-svg"
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label={title}
          >
            {[0, 1, 2, 3, 4].map((step) => {
              const value = scaleMax * (1 - step / 4)
              const y = TOP + (step / 4) * INNER_HEIGHT
              return (
                <g key={step}>
                  <line
                    className="monitoring-chart-grid"
                    x1={LEFT}
                    x2={WIDTH - RIGHT}
                    y1={y}
                    y2={y}
                  />
                  <text
                    className="monitoring-chart-axis-label"
                    x={LEFT - 8}
                    y={y + 4}
                    textAnchor="end"
                  >
                    {formatValue(value)}
                  </text>
                </g>
              )
            })}
            {axisTicks.map((tick) => (
              <text
                key={`${tick.x}-${tick.label}`}
                className="monitoring-chart-axis-label"
                x={tick.x}
                y={HEIGHT - 10}
                textAnchor={tick.anchor}
              >
                {tick.label}
              </text>
            ))}
            {series.map((entry) => {
              const lastIndex = entry.values.findLastIndex(
                (value) => value !== null && Number.isFinite(value),
              )
              const lastValue = lastIndex >= 0 ? entry.values[lastIndex] : null
              return (
                <g key={entry.label}>
                  <path
                    d={pathFor(entry.values)}
                    fill="none"
                    stroke={entry.color}
                    strokeWidth={2.5}
                    strokeDasharray={entry.dash}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {lastValue !== null && lastIndex >= 0 && (
                    <circle
                      cx={xPosition(lastIndex)}
                      cy={yPosition(lastValue)}
                      r={3}
                      fill={entry.color}
                    />
                  )}
                </g>
              )
            })}
          </svg>
          <ul className="monitoring-chart-legend">
            {series.map((entry) => {
              const lastValue = latestValue(entry.values)
              const swatchStyle = entry.dash
                ? {
                    width: '14px',
                    height: 0,
                    borderTop: `2px dashed ${entry.color}`,
                  }
                : { backgroundColor: entry.color }
              return (
                <li key={entry.label}>
                  <span className="monitoring-chart-swatch" style={swatchStyle} />
                  <span>{entry.label}</span>
                  <strong>
                    {lastValue === null ? '—' : formatValue(lastValue)}
                  </strong>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <p className="monitoring-chart-empty">{emptyMessage}</p>
      )}
    </article>
  )
}
