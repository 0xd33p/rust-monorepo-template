import { apiFetch, readApiError } from '../client'
import { parseOverview } from './parse'
import type { MonitoringOverview, MonitoringWindow } from './types'

export type {
  AuthTelemetry,
  BackgroundTaskStatus,
  BackgroundTaskTelemetry,
  DatabaseOperationTelemetry,
  DatabasePoolTelemetry,
  DatabaseTelemetry,
  EndpointPerformance,
  HttpKpis,
  LatencyPercentiles,
  MonitoringOverview,
  MonitoringSeriesPoint,
  MonitoringWindow,
  ProcessTelemetry,
  ServiceStatus,
} from './types'

export async function fetchMonitoringOverview(
  window: MonitoringWindow = '5m',
  signal?: AbortSignal,
): Promise<MonitoringOverview> {
  const response = await apiFetch(`/api/monitoring/overview?window=${window}`, {
    signal,
  })
  if (!response.ok) {
    throw await readApiError(response)
  }
  return parseOverview(await response.json(), response.status)
}
