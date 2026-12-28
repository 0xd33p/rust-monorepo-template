import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  assertText,
  waitDetached,
  waitVisible,
} from './assertions'
import { baseUrl, messages } from './config'

export async function openApp(page: Page): Promise<void> {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', { name: messages.loginHeading, exact: true }),
    'login heading',
  )
  assertPath(page, '/login', 'root redirects to login')
}

export async function openRegister(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', { name: messages.registerHeading, exact: true }),
    'register heading',
  )
  assertPath(page, '/register', 'register path')
}

export async function openAdminPortal(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminLoginHeading,
      exact: true,
    }),
    'admin login heading',
  )
}

export async function fillAdminLoginForm(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
}

export async function submitAdminLogin(page: Page): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/admin/session',
  )
  await page
    .getByRole('button', { name: messages.adminLoginSubmit, exact: true })
    .click()
  return responsePromise
}

export async function waitForAdminArea(page: Page): Promise<void> {
  await waitVisible(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    'admin navigation',
  )
}

export async function signInAtAdminPortal(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await openAdminPortal(page)
  await fillAdminLoginForm(page, email, password)
  const response = await submitAdminLogin(page)
  assertEqual(response.status(), 200, 'admin login status')
  await waitForAdminArea(page)
}

export async function adminSignOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminLoginHeading,
      exact: true,
    }),
    'admin login heading after sign-out',
  )
  await waitDetached(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    'admin navigation after sign-out',
  )
}

export async function leaveAdminToNotes(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: messages.adminBackToNotes, exact: true })
    .click()
  await page.waitForURL((url) => url.pathname === '/notes')
  assertPath(page, '/notes', 'notes path after leaving admin')
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading after leaving admin',
  )
}

export async function openSetup(page: Page): Promise<void> {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', { name: messages.setupHeading, exact: true }),
    'setup heading',
  )
  assertPath(page, '/setup', 'root redirects to setup')
}

export async function fillSetupForm(
  page: Page,
  email: string,
  password: string,
  confirmPassword = password,
): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page
    .getByLabel('Xác nhận mật khẩu', { exact: true })
    .fill(confirmPassword)
}

export async function clickSetupSubmit(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: messages.setupSubmit, exact: true })
    .click()
}

export async function submitSetup(page: Page): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/setup/admin',
  )
  await clickSetupSubmit(page)
  return responsePromise
}

export async function fillRegisterForm(
  page: Page,
  email: string,
  password: string,
  confirmPassword = password,
): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(confirmPassword)
}

export async function submitRegister(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
}

export async function registerAndWait(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await fillRegisterForm(page, email, password)
  await submitRegister(page)
  await waitForSignedIn(page, email)
}

export async function waitForSignedIn(page: Page, email: string): Promise<void> {
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading',
  )
  assertPath(page, '/notes', 'notes path after sign-in')
  await assertText(page.getByText(email, { exact: true }), email, 'signed-in email')
}

export async function reloadSignedIn(page: Page, email: string): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading after reload',
  )
  await assertText(page.getByText(email, { exact: true }), email, 'reloaded email')
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await waitVisible(
    page.getByRole('heading', { name: messages.loginHeading, exact: true }),
    'login heading after sign-out',
  )
  assertPath(page, '/login', 'login path after sign-out')
  await waitDetached(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading after sign-out',
  )
}

export async function switchToLogin(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await waitVisible(
    page.getByRole('heading', { name: messages.loginHeading, exact: true }),
    'login heading',
  )
  assertPath(page, '/login', 'login path')
}

export async function switchToRegister(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
  await waitVisible(
    page.getByRole('heading', { name: messages.registerHeading, exact: true }),
    'register heading',
  )
  assertPath(page, '/register', 'register path')
}

export async function fillLoginForm(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
}

export async function submitLogin(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
}

export async function waitForAlert(page: Page, message: string, label: string) {
  await assertText(
    page.getByRole('alert').filter({ hasText: message }),
    message,
    label,
  )
}

export function noteItem(page: Page, title: string) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

export async function fillNoteForm(
  page: Page,
  title: string,
  body: string,
): Promise<void> {
  await page.getByLabel('Tiêu đề', { exact: true }).fill(title)
  await page.getByLabel('Nội dung', { exact: true }).fill(body)
}

export async function submitCreateNote(page: Page): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/notes',
  )
  await page.getByRole('button', { name: 'Tạo ghi chú', exact: true }).click()
  return responsePromise
}

export async function createNoteAndWait(
  page: Page,
  title: string,
  body: string,
): Promise<{ id: string }> {
  await fillNoteForm(page, title, body)
  const response = await submitCreateNote(page)
  assertEqual(response.status(), 201, 'create note status')
  const payload = (await response.json()) as { id?: unknown }
  if (typeof payload.id !== 'string') {
    throw new Error('create note response did not contain an id')
  }
  await waitVisible(
    page.getByRole('heading', { name: title, exact: true }),
    `note "${title}"`,
  )
  await waitVisible(page.getByText(body, { exact: true }), `note body "${title}"`)
  return { id: payload.id }
}

export async function startDelete(page: Page, title: string): Promise<void> {
  const item = noteItem(page, title)
  await item.getByRole('button', { name: 'Xóa', exact: true }).click()
  await waitVisible(
    item.getByText('Xóa ghi chú này?', { exact: true }),
    'delete confirmation',
  )
}

export async function cancelDelete(page: Page, title: string): Promise<void> {
  const item = noteItem(page, title)
  await item.getByRole('button', { name: 'Hủy', exact: true }).click()
  await item
    .getByText('Xóa ghi chú này?', { exact: true })
    .waitFor({ state: 'hidden' })
  await waitVisible(
    item.getByRole('button', { name: 'Xóa', exact: true }),
    'delete button after cancel',
  )
}

export async function confirmDelete(
  page: Page,
  title: string,
): Promise<Response> {
  const item = noteItem(page, title)
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      new URL(response.url()).pathname.startsWith('/api/notes/'),
  )
  await item.getByRole('button', { name: 'Xác nhận xóa', exact: true }).click()
  return responsePromise
}

export async function assertEmptyNotes(page: Page): Promise<void> {
  await waitVisible(
    page.getByRole('heading', { name: messages.emptyNotesHeading, exact: true }),
    'empty notes state',
  )
  await assertCount(page.getByRole('listitem'), 0, 'visible note count')
}

export async function assertNoteCount(page: Page, count: number): Promise<void> {
  await assertCount(page.getByRole('listitem'), count, 'visible note count')
}
