import { ApiError, isRecord } from '../../client'
import type {
  AuthTelemetry,
  BackgroundTaskStatus,
  BackgroundTaskTelemetry,
} from '../types'
import { parseCount, parseOptionalNumber, parseOptionalString } from './primitives'

export function parseAuth(value: unknown, status: number): AuthTelemetry {
  if (!isRecord(value)) {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    sign_in_success: parseCount(value.sign_in_success, status),
    sign_in_failure: parseCount(value.sign_in_failure, status),
    sign_in_lockout: parseCount(value.sign_in_lockout, status),
    rate_limited: parseCount(value.rate_limited, status),
    registration: parseCount(value.registration, status),
    setup_completed: parseCount(value.setup_completed, status),
    csrf_rejected: parseCount(value.csrf_rejected, status),
  }
}

function parseTaskStatus(value: unknown, status: number): BackgroundTaskStatus {
  if (value === 'pending' || value === 'healthy' || value === 'error') {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

function parseBackgroundTask(
  value: unknown,
  status: number,
): BackgroundTaskTelemetry {
  if (!isRecord(value) || typeof value.name !== 'string') {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    name: value.name,
    status: parseTaskStatus(value.status, status),
    last_success_at: parseOptionalString(value.last_success_at, status),
    last_duration_ms: parseOptionalNumber(value.last_duration_ms, status),
    consecutive_failures: parseCount(value.consecutive_failures, status),
  }
}

export function parseBackgroundTasks(
  value: unknown,
  status: number,
): BackgroundTaskTelemetry[] {
  if (!Array.isArray(value)) {
    throw new ApiError(status, 'invalid_response')
  }
  return value.map((task) => parseBackgroundTask(task, status))
}
