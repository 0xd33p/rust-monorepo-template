import { ApiError, isRecord } from '../../client'
import type { AlertSeverity, MonitoringAlert } from '../types'
import { parseOptionalString } from './primitives'

function parseSeverity(value: unknown, status: number): AlertSeverity {
  if (value === 'warning' || value === 'critical') {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

function parseAlert(value: unknown, status: number): MonitoringAlert {
  if (!isRecord(value) || typeof value.code !== 'string') {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    code: value.code,
    severity: parseSeverity(value.severity, status),
    task: parseOptionalString(value.task, status),
  }
}

export function parseAlerts(value: unknown, status: number): MonitoringAlert[] {
  if (!Array.isArray(value)) {
    throw new ApiError(status, 'invalid_response')
  }
  return value.map((alert) => parseAlert(alert, status))
}
