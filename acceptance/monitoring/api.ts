import type { Page } from 'playwright'
import { assertEqual } from '../assertions'
import { baseUrl } from '../config'

export const OVERVIEW_PATH = '/api/monitoring/overview'
export const OVERVIEW_ROUTE = /\/api\/monitoring\/overview(\?.*)?$/

export interface BrowserApiResult {
  status: number
  cacheControl: string | null
  body: unknown
  text: string
}

export function isOverviewRequestUrl(url: string): boolean {
  return new URL(url).pathname === OVERVIEW_PATH
}

export async function fetchOverviewFromPage(page: Page): Promise<BrowserApiResult> {
  return page.evaluate(async () => {
    const response = await fetch('/api/monitoring/overview', {
      credentials: 'same-origin',
    })
    const text = await response.text()
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
    return {
      status: response.status,
      cacheControl: response.headers.get('cache-control'),
      body,
      text,
    }
  })
}

export async function fetchAnonymousOverviewStatus(): Promise<{
  status: number
  code: string
}> {
  const response = await fetch(`${baseUrl}/api/monitoring/overview`)
  const body = (await response.json()) as { error?: { code?: string } }
  return { status: response.status, code: body.error?.code ?? '' }
}

export async function createRoleAsAdmin(
  page: Page,
  name: string,
  permissions: string[],
): Promise<string> {
  return page.evaluate(
    async ({ name, permissions }) => {
      const response = await fetch('/api/roles', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF': '1',
        },
        body: JSON.stringify({ name, permissions }),
      })
      const body = (await response.json()) as { id?: unknown }
      if (response.status !== 201 || typeof body.id !== 'string') {
        throw new Error(`create role failed with ${response.status}`)
      }
      return body.id
    },
    { name, permissions },
  )
}

export async function replaceUserRolesAsAdmin(
  page: Page,
  userId: string,
  roleIds: string[],
): Promise<void> {
  const status = await page.evaluate(
    async ({ userId, roleIds }) => {
      const response = await fetch(`/api/users/${userId}/roles`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF': '1',
        },
        body: JSON.stringify({ role_ids: roleIds }),
      })
      return response.status
    },
    { userId, roleIds },
  )
  assertEqual(status, 200, `assign roles status for ${userId}`)
}
