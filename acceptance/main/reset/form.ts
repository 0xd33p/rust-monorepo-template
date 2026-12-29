import type { Page, Response } from 'playwright'
import { messages } from '../../config'

export async function fillResetPasswordForm(
  page: Page,
  password: string,
  confirmation = password,
): Promise<void> {
  await page
    .getByLabel(messages.resetNewPasswordLabel, { exact: true })
    .fill(password)
  await page
    .getByLabel(messages.resetConfirmLabel, { exact: true })
    .fill(confirmation)
}

export function waitForResetResponse(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/auth/password/reset',
  )
}
