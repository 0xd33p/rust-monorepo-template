import { expect, test } from 'bun:test'
import { isExpectedConsoleError } from './browser-rules'

test('isExpectedConsoleError ignores only the pre-login /api/auth/me 401 resource error', () => {
  expect(
    isExpectedConsoleError(
      'Failed to load resource: the server responded with a status of 401 (Unauthorized)',
      'https://localhost:41001/api/auth/me',
    ),
  ).toBe(true)
  expect(
    isExpectedConsoleError(
      'Failed to load resource: the server responded with a status of 401 (Unauthorized)',
      'https://localhost:41001/api/setup/status',
    ),
  ).toBe(false)
  expect(
    isExpectedConsoleError(
      'Failed to load resource: the server responded with a status of 404 (Not Found)',
      'https://localhost:41001/api/auth/me',
    ),
  ).toBe(false)
  expect(
    isExpectedConsoleError(
      'Refused to load the script because it violates the CSP',
      'https://localhost:41001/api/auth/me',
    ),
  ).toBe(false)
  expect(isExpectedConsoleError('401 error', undefined)).toBe(false)
})
