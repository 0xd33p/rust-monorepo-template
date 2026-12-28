import type { Page } from 'playwright'
import { assertText } from '../assertions'

export async function waitForAlert(
  page: Page,
  message: string,
  label: string,
) {
  await assertText(
    page.getByRole('alert').filter({ hasText: message }),
    message,
    label,
  )
}
