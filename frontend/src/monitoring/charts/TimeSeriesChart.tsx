import {
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { formatChartTime } from '../format'

export interface ChartSeries {
  key: string
  label: string
  color: string
  dash?: string
  values: (number | null)[]
}

interface TimeSeriesChartProps {
  id: string
  title: string
  timestamps: string[]
  rangeStart: number
  rangeEnd: number
  series: ChartSeries[]
  formatValue: (value: number) => string
  emptyMessage: string
}

function latestValue(values: (number | null)[]): number | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index]
    if (value !== null && Number.isFinite(value)) {
      return value
    }
  }
  return null
}

export default function TimeSeriesChart({
  id,
  title,
  timestamps,
  rangeStart,
  rangeEnd,
  series,
  formatValue,
  emptyMessage,
}: TimeSeriesChartProps) {
  const finiteValues = series.flatMap((entry) =>
    entry.values.filter(
      (value): value is number => value !== null && Number.isFinite(value),
    ),
  )
  const hasData = finiteValues.length > 0 && timestamps.length > 0

  const config: ChartConfig = Object.fromEntries(
    series.map((entry) => [
      entry.key,
      { label: entry.label, color: entry.color },
    ]),
  )
  const data = timestamps.map((timestamp, index) => {
    const parsed = Date.parse(timestamp)
    const row: Record<string, number | null> = {
      time: Number.isFinite(parsed) ? parsed : rangeEnd,
    }
    for (const entry of series) {
      row[entry.key] = entry.values[index] ?? null
    }
    return row
  })
  const formatTimeValue = (value: number) =>
    formatChartTime(new Date(value).toISOString())

  return (
    <Card size="sm" data-chart-card={id} className="min-w-0">
      <CardHeader>
        <h3 className="text-base font-medium">{title}</h3>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {hasData ? (
          <>
            <ChartContainer
              id={id}
              config={config}
              role="img"
              aria-label={title}
              className="aspect-auto h-[220px] w-full"
            >
              <LineChart
                data={data}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="time"
                  type="number"
                  domain={[rangeStart, rangeEnd]}
                  allowDataOverflow
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tickCount={3}
                  tickFormatter={(value) => formatTimeValue(Number(value))}
                />
                <YAxis
                  width={64}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => formatValue(Number(value))}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(value) =>
                        formatTimeValue(Number(value))
                      }
                    />
                  }
                />
                {series.map((entry) => (
                  <Line
                    key={entry.key}
                    dataKey={entry.key}
                    name={entry.label}
                    type="monotone"
                    stroke={`var(--color-${entry.key})`}
                    strokeWidth={2.5}
                    strokeDasharray={entry.dash}
                    dot={false}
                    activeDot={{ r: 3 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ChartContainer>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {series.map((entry) => {
                const lastValue = latestValue(entry.values)
                return (
                  <li
                    key={entry.key}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span>{entry.label}</span>
                    <span className="font-medium text-foreground">
                      {lastValue === null ? '—' : formatValue(lastValue)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        )}
      </CardContent>
    </Card>
  )
}
