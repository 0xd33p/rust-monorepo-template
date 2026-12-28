import type { Page, Response } from 'playwright'
import {
  assertPath,
  assertText,
  waitDetached,
  waitVisible,
} from '../assertions'
import { baseUrl, messages } from '../config'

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
