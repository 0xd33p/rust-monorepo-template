import { ApiError, isRecord } from '../../client'
import type { MonitoringOverview } from '../types'
import { parseAlerts } from './alerts'
import {
  parseDatabase,
  parseEndpoint,
  parseHttp,
  parseProcess,
  parseSeriesPoint,
  parseService,
  parseWindow,
} from './overview'
import { parseAuth, parseBackgroundTasks } from './telemetry'

export function parseOverview(body: unknown, status: number): MonitoringOverview {
  if (
    isRecord(body) &&
    typeof body.collected_at === 'string' &&
    Array.isArray(body.endpoints) &&
    Array.isArray(body.series) &&
    Array.isArray(body.background_tasks) &&
    Array.isArray(body.alerts)
  ) {
    return {
      collected_at: body.collected_at,
      window: parseWindow(body.window, status),
      service: parseService(body.service, status),
      http: parseHttp(body.http, status),
      window_kpis: parseHttp(body.window_kpis, status),
      series: body.series.map((point) => parseSeriesPoint(point, status)),
      process: parseProcess(body.process, status),
      database: parseDatabase(body.database, status),
      endpoints: body.endpoints.map((endpoint) =>
        parseEndpoint(endpoint, status),
      ),
      auth: parseAuth(body.auth, status),
      background_tasks: parseBackgroundTasks(body.background_tasks, status),
      alerts: parseAlerts(body.alerts, status),
    }
  }
  throw new ApiError(status, 'invalid_response')
}
