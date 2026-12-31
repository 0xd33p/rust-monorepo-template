import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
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
  const deadline = Date.now() + 15_000
  let lastEmail: string | null = null
  while (Date.now() < deadline) {
    try {
      lastEmail = await page.evaluate(async () => {
        const response = await fetch('/api/auth/me', {
          credentials: 'same-origin',
        })
        if (!response.ok) {
          return null
        }
        const body = (await response.json()) as { email?: unknown }
        return typeof body.email === 'string' ? body.email : null
      })
    } catch {
      lastEmail = null
    }
    if (lastEmail === email) {
      return
    }
    await page.waitForTimeout(100)
  }
  throw new Error(
    `signed-in session for ${email} did not become available (last: ${String(lastEmail)})`,
  )
}

export async function reloadSignedIn(page: Page, email: string): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForSignedIn(page, email)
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

export async function assertCenteredAuthCard(
  page: Page,
  label: string,
): Promise<void> {
  const card = page.locator('[data-slot="card"]')
  await waitVisible(card, `${label} auth card`)
  const box = await card.boundingBox()
  const viewport = page.viewportSize()
  if (box === null || viewport === null) {
    throw new Error(`${label} auth card did not have a layout box`)
  }
  const centerOffset = Math.abs(box.x + box.width / 2 - viewport.width / 2)
  assertEqual(centerOffset <= 1, true, `${label} auth card horizontal center`)
  assertEqual(box.x >= 0, true, `${label} auth card inside viewport`)
  assertEqual(box.width <= 384, true, `${label} auth card max width`)
}

export async function assertNoPasswordHints(
  page: Page,
  label: string,
): Promise<void> {
  await assertCount(
    page.getByText('Từ 15 đến 128 ký tự.', { exact: true }),
    0,
    `${label} password length hint count`,
  )
  await assertCount(
    page.getByText('Không dùng mật khẩu phổ biến.', { exact: true }),
    0,
    `${label} password common hint count`,
  )
  await assertCount(
    page.locator('[id$="password-requirements"]'),
    0,
    `${label} password requirements id count`,
  )
}

export async function assertNoSocialButtons(
  page: Page,
  label: string,
): Promise<void> {
  const socialButtons = page.getByRole('button', {
    name: /google|github|facebook/i,
  })
  assertEqual(
    await socialButtons.count(),
    0,
    `${label} social login button count`,
  )
}
