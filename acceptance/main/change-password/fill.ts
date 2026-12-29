import type { Page, Response } from 'playwright'
import { messages } from '../../config'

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
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/auth/password/change',
  )
}
