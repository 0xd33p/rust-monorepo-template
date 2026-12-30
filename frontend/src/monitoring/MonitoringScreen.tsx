import { useState, useSyncExternalStore } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  fetchMonitoringOverview,
  type MonitoringWindow,
} from '../api/monitoring'
import AlertsPanel from './alerts/AlertsPanel'
import ChartsPanel from './charts/ChartsPanel'
import DatabaseOperationsPanel from './database/DatabaseOperationsPanel'
import EndpointTable from './endpoints/EndpointTable'
import KpiCards from './kpis/KpiCards'
import { MonitoringPoller } from './poller'
import ResourcePanel from './resources/ResourcePanel'
import ServiceStatus from './status/ServiceStatus'
import AuthPanel from './telemetry/AuthPanel'
import BackgroundTasksPanel from './telemetry/BackgroundTasksPanel'

const WINDOW_OPTIONS: Array<{ value: MonitoringWindow; label: string }> = [
  { value: '5m', label: '5 phút' },
  { value: '15m', label: '15 phút' },
  { value: '1h', label: '1 giờ' },
]

interface MonitoringScreenProps {
  onSessionExpired: () => void
}

export default function MonitoringScreen({
  onSessionExpired,
}: MonitoringScreenProps) {
  const [poller] = useState(
    () => new MonitoringPoller(fetchMonitoringOverview, onSessionExpired),
  )
  const snapshot = useSyncExternalStore(
    poller.subscribe,
    poller.getSnapshot,
    poller.getSnapshot,
  )
  const overview = snapshot.overview

  return (
    <div
      data-monitoring-screen
      className="mx-auto flex w-full max-w-[1180px] min-w-0 flex-col gap-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Hiệu năng hệ thống
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Giám sát</h1>
          <p className="max-w-[58ch] text-base text-muted-foreground">
            Tự động làm mới mỗi 5 giây. Tạm dừng khi cần xem lại số liệu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <div
            role="group"
            aria-label="Khoảng thời gian"
            className="inline-flex items-center gap-1 rounded-lg border bg-muted p-1 max-sm:grid max-sm:w-full max-sm:grid-cols-3"
          >
            {WINDOW_OPTIONS.map((option) => {
              const active = snapshot.window === option.value
              return (
                <Button
                  type="button"
                  key={option.value}
                  variant={active ? 'default' : 'ghost'}
                  size="sm"
                  className="max-sm:w-full"
                  onClick={() => poller.setWindow(option.value)}
                  aria-pressed={active}
                >
                  {option.label}
                </Button>
              )
            })}
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => (snapshot.paused ? poller.resume() : poller.pause())}
          >
            {snapshot.paused
              ? 'Tiếp tục tự động làm mới'
              : 'Tạm dừng tự động làm mới'}
          </Button>
          <Button type="button" variant="secondary" onClick={poller.retry}>
            Làm mới ngay
          </Button>
        </div>
      </header>

      {overview === null && snapshot.status === 'loading' && (
        <Card role="status">
          <CardContent className="text-sm text-muted-foreground">
            Đang tải dữ liệu giám sát…
          </CardContent>
        </Card>
      )}

      {overview === null && snapshot.status === 'error' && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>
            <h2 className="text-sm font-medium">
              Không thể tải dữ liệu giám sát
            </h2>
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{snapshot.error ?? 'Đã xảy ra lỗi. Vui lòng thử lại.'}</p>
            <Button type="button" onClick={poller.retry}>
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {overview !== null && (
        <>
          {snapshot.stale && (
            <Alert
              role="status"
              className="border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <AlertDescription>
                Dữ liệu có thể đã cũ. Không thể làm mới lúc này
                {snapshot.error ? `: ${snapshot.error}` : '.'}
              </AlertDescription>
            </Alert>
          )}
          <ServiceStatus overview={overview} />
          <AlertsPanel overview={overview} />
          <KpiCards overview={overview} />
          <ChartsPanel overview={overview} />
          <ResourcePanel overview={overview} />
          <DatabaseOperationsPanel overview={overview} />
          <AuthPanel overview={overview} />
          <BackgroundTasksPanel overview={overview} />
          <EndpointTable overview={overview} />
        </>
      )}
    </div>
  )
}
