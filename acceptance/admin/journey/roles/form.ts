import type { Page, Response } from 'playwright'
import { assertEqual, waitVisible } from '../../../assertions'
import { messages } from '../../../config'
import { roleItem } from '../session'

export async function togglePermission(
  page: Page,
  code: string,
  checked: boolean,
): Promise<void> {
  const checkbox = page.getByRole('checkbox', { name: new RegExp(code) })
  if (checked) {
    await checkbox.check()
  } else {
    await checkbox.uncheck()
  }
}

export async function submitRoleForm(
  page: Page,
  method: 'POST' | 'PUT',
  pathPrefix: string,
  buttonName: string,
): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      new URL(response.url()).pathname.startsWith(pathPrefix),
  )
  await page.getByRole('button', { name: buttonName, exact: true }).click()
  return responsePromise
}

export async function submitRoleCreateWithLoading(
  page: Page,
): Promise<Response> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/roles', async (route) => {
    if (route.request().method() === 'POST') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/roles',
    )
    await page
      .getByRole('button', { name: messages.adminCreateSubmit, exact: true })
      .click()
    const loadingButton = page.getByRole('button', {
      name: 'Đang tạo…',
      exact: true,
    })
    await waitVisible(loadingButton, 'role create loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'role create loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'role create loading aria-busy',
    )
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/roles')
  }
}

export async function confirmRoleDeleteWithLoading(
  page: Page,
  roleName: string,
): Promise<Response> {
  const item = roleItem(page, roleName)
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/roles/*', async (route) => {
    if (route.request().method() === 'DELETE') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith('/api/roles/'),
    )
    await item
      .getByRole('button', { name: messages.adminConfirmDelete, exact: true })
      .click()
    const loadingButton = item.getByRole('button', {
      name: 'Đang xóa…',
      exact: true,
    })
    await waitVisible(loadingButton, 'role delete loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'role delete loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'role delete loading aria-busy',
    )
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/roles/*')
  }
}
