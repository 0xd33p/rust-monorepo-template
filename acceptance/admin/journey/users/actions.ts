import type { Page, Response } from 'playwright'
import { assertEqual, waitVisible } from '../../../assertions'
import { messages } from '../../../config'
import { userItem } from '../session'

export async function findUser(
  page: Page,
  email: string,
  expectedEmail: string,
  headingLabel: string,
): Promise<{ response: Response; item: ReturnType<typeof userItem> }> {
  const response = await searchUser(page, email)
  const item = await waitForUserItem(page, expectedEmail, headingLabel)
  return { response, item }
}

export async function findUserWithLoading(
  page: Page,
  email: string,
  expectedEmail: string,
  headingLabel: string,
): Promise<{ response: Response; item: ReturnType<typeof userItem> }> {
  const response = await searchUserWithLoading(page, email)
  const item = await waitForUserItem(page, expectedEmail, headingLabel)
  return { response, item }
}

async function waitForUserItem(
  page: Page,
  email: string,
  headingLabel: string,
): Promise<ReturnType<typeof userItem>> {
  const item = userItem(page, email)
  await waitVisible(
    item.getByRole('heading', { name: email, exact: true }),
    headingLabel,
  )
  return item
}

function usersResponse(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/users',
  )
}

function rolesResponse(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname.startsWith('/api/users/') &&
      new URL(response.url()).pathname.endsWith('/roles'),
  )
}

export async function submitUserSearch(page: Page): Promise<Response> {
  const responsePromise = usersResponse(page)
  await page
    .getByRole('button', { name: messages.adminUserSearchSubmit, exact: true })
    .click()
  return responsePromise
}

export async function searchUser(page: Page, email: string): Promise<Response> {
  await page
    .getByLabel(messages.adminUserSearchLabel, { exact: true })
    .fill(email)
  return submitUserSearch(page)
}

export async function searchUserWithLoading(
  page: Page,
  email: string,
): Promise<Response> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/users*', async (route) => {
    if (
      route.request().method() === 'GET' &&
      new URL(route.request().url()).pathname === '/api/users'
    ) {
      await gate
    }
    await route.continue()
  })
  try {
    await page
      .getByLabel(messages.adminUserSearchLabel, { exact: true })
      .fill(email)
    const responsePromise = usersResponse(page)
    await page
      .getByRole('button', { name: messages.adminUserSearchSubmit, exact: true })
      .click()
    const loadingButton = page.getByRole('button', {
      name: 'Đang tìm…',
      exact: true,
    })
    await waitVisible(loadingButton, 'user search loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'user search loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'user search loading aria-busy',
    )
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/users*')
  }
}

export async function saveUserRoles(
  page: Page,
  email: string,
): Promise<Response> {
  const item = userItem(page, email)
  const responsePromise = rolesResponse(page)
  await item
    .getByRole('button', { name: messages.adminSaveRoles, exact: true })
    .click()
  return responsePromise
}

export async function saveUserRolesWithLoading(
  page: Page,
  email: string,
): Promise<Response> {
  const item = userItem(page, email)
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/users/*/roles', async (route) => {
    if (route.request().method() === 'PUT') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = rolesResponse(page)
    await item
      .getByRole('button', { name: messages.adminSaveRoles, exact: true })
      .click()
    const loadingButton = item.getByRole('button', {
      name: 'Đang lưu…',
      exact: true,
    })
    await waitVisible(loadingButton, 'user roles save loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'user roles save loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'user roles save loading aria-busy',
    )
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/users/*/roles')
  }
}
