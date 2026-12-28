import { ApiError } from '../../client'

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function parseCount(value: unknown, status: number): number {
  if (isFiniteNumber(value)) {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseOptionalNumber(
  value: unknown,
  status: number,
): number | null {
  if (value === null) {
    return null
  }
  if (isFiniteNumber(value)) {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseOptionalString(
  value: unknown,
  status: number,
): string | null {
  if (value === null) {
    return null
  }
  if (typeof value === 'string') {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}
