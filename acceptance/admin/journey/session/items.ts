import type { Page } from 'playwright'

export function roleItem(page: Page, name: string) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
}

export function userItem(page: Page, email: string) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: email, exact: true }) })
}
