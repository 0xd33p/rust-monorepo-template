import type { Page, Response } from 'playwright'
import { messages } from '../../config'

export const CHANGE_PASSWORD_PATH = '/api/auth/password/change'

export function isChangePasswordRequest(request: {
  method(): string
  url(): string
}): boolean {
  return (
    request.method() === 'POST' &&
    new URL(request.url()).pathname === CHANGE_PASSWORD_PATH
  )
}

export async function fillChangePasswordForm(
  page: Page,
  currentPassword: string,
  nextPassword: string,
  confirmation = nextPassword,
): Promise<void> {
  await page
    .getByLabel(messages.changeCurrentLabel, { exact: true })
    .fill(currentPassword)
  await page
    .getByLabel(messages.changeNewLabel, { exact: true })
    .fill(nextPassword)
  await page
    .getByLabel(messages.changeConfirmLabel, { exact: true })
    .fill(confirmation)
}

export function waitForChangeResponse(page: Page): Promise<Response> {
  return page.waitForResponse((response) =>
    isChangePasswordRequest(response.request()),
  )
}
