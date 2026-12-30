import { expect, test } from 'bun:test'
import { parseUser, parseUserSummary } from './auth'

test('auth user parsers require and expose email_verified', () => {
  const body = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'person@example.com',
    created_at: '2026-12-30T00:00:00Z',
    email_verified: true,
    permissions: ['notes:read'],
  }
  expect(parseUser(body, 200)).toEqual({
    id: body.id,
    email: body.email,
    created_at: body.created_at,
    email_verified: true,
    permissions: body.permissions,
  })
  expect(parseUserSummary({ ...body, permissions: undefined }, 200)).toEqual({
    id: body.id,
    email: body.email,
    created_at: body.created_at,
    email_verified: true,
    permissions: [],
  })
  const { email_verified: _ignored, ...missing } = body
  expect(() => parseUserSummary(missing, 200)).toThrow()
  expect(() => parseUser(missing, 200)).toThrow()
})
