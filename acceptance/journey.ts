import type { Browser, Page } from 'playwright'
import {
  AcceptanceRun,
  assertCount,
  assertEqual,
  assertFontSize,
  assertFontWeight,
  assertInputValue,
  assertPath,
  assertText,
  errorMessage,
  waitDetached,
  waitVisible,
  type Scenario,
} from './assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  viewports,
  type Viewport,
} from './config'
import { closeRecordedPage, openRecordedPage } from './recording'
import {
  assertEmptyNotes,
  assertNoteCount,
  cancelDelete,
  confirmDelete,
  createNoteAndWait,
  fillLoginForm,
  fillRegisterForm,
  noteItem,
  openApp,
  reloadSignedIn,
  signOut,
  startDelete,
  submitCreateNote,
  submitLogin,
  submitRegister,
  switchToRegister,
  waitForAlert,
  waitForSignedIn,
} from './ui'

export async function runMainJourneys(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  for (const viewport of viewports) {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    await runMainJourney(run, browser, viewport, runId)
  }
}

async function runMainJourney(
  run: AcceptanceRun,
  browser: Browser,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const scenarioName = `main-${viewport.label}`
  await run.runScenario(scenarioName, async (scenario) => {
    const recorded = await openRecordedPage(browser, viewport, scenarioName)
    try {
      await journey(scenario, recorded.page, viewport, runId)
    } catch (error) {
      await scenario
        .screenshot(recorded.page, `${scenarioName}-failure`)
        .catch((screenshotError) => {
          console.error(
            `    WARN could not capture failure screenshot: ${errorMessage(screenshotError)}`,
          )
        })
      throw error
    } finally {
      await closeRecordedPage(recorded, scenario, scenarioName)
    }
  })
}

async function journey(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const email = `main-${viewport.label}-${runId}@example.com`
  const noteTitle = `Ghi chú ${viewport.label} ${runId}`
  const noteBody = `Nội dung ghi chú ${viewport.label}`
  const survivorTitle = `Ghi chú còn lại ${viewport.label} ${runId}`
  const survivorBody = 'Nội dung còn lại sau đăng nhập lại.'
  const deleteRequests: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'DELETE' &&
      new URL(request.url()).pathname.startsWith('/api/notes/')
    ) {
      deleteRequests.push(request.url())
    }
  })

  await scenario.step(
    'shows the Vietnamese session error and retries into login',
    async () => {
      await page.route('**/api/setup/status', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'internal_error' } }),
        }),
      )
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', {
          name: 'Không thể kiểm tra phiên đăng nhập',
          exact: true,
        }),
        'session error heading',
      )
      const retryButton = page.getByRole('button', {
        name: 'Thử lại',
        exact: true,
      })
      await assertFontSize(
        retryButton,
        '17px',
        'session error retry design-system size',
      )
      await assertFontWeight(
        retryButton,
        '700',
        'session error retry design-system weight',
      )
      await scenario.screenshot(page, `main-${viewport.label}-session-error`)
      await page.unroute('**/api/setup/status')
      await retryButton.click()
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after retry',
      )
    },
  )

  await scenario.step(
    'routes the root and guards Notes with a safe return path',
    async () => {
      await openApp(page)
      await assertFontSize(
        page.getByLabel('Email', { exact: true }),
        '15px',
        'login email design-system size',
      )
      await assertFontSize(
        page.getByRole('button', { name: messages.loginHeading, exact: true }),
        '17px',
        'login submit design-system size',
      )
      await assertFontWeight(
        page.getByRole('button', { name: messages.loginHeading, exact: true }),
        '700',
        'login submit design-system weight',
      )
      await page.goto(`${baseUrl}/notes?from=guard`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading for guarded Notes',
      )
      const guarded = new URL(page.url())
      assertEqual(guarded.pathname, '/login', 'guarded Notes redirect pathname')
      assertEqual(
        guarded.searchParams.get('next'),
        '/notes?from=guard',
        'guarded Notes redirect next',
      )
      await switchToRegister(page)
      assertEqual(
        new URL(page.url()).searchParams.get('next'),
        '/notes?from=guard',
        'register preserves next',
      )
      await waitVisible(
        page.getByText(
          'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
        ),
        'registration description',
      )
      await assertCount(
        page.getByRole('button', { name: 'Đăng ký', exact: true }),
        1,
        'register button count',
      )
      await assertFontSize(
        page.getByLabel('Mật khẩu', { exact: true }),
        '15px',
        'register password design-system size',
      )
      await assertFontSize(
        page.getByRole('button', { name: 'Đăng ký', exact: true }),
        '17px',
        'register submit design-system size',
      )
    },
  )

  await scenario.step(
    'shows Vietnamese registration validation errors and keeps input',
    async () => {
      await fillRegisterForm(page, 'not-an-email', 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidEmail, 'register email error')
      const emailInput = page.getByLabel('Email', { exact: true })
      await assertInputValue(
        emailInput,
        'not-an-email',
        'invalid email value preserved',
      )
      assertEqual(
        await emailInput.getAttribute('aria-invalid'),
        'true',
        'register email aria-invalid',
      )
      assertEqual(
        await emailInput.getAttribute('aria-describedby'),
        'email-error',
        'register email describedby',
      )
      await assertFontSize(
        page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
        '13px',
        'register email error design-system size',
      )
      await scenario.screenshot(page, `main-${viewport.label}-register-validation`)

      await fillRegisterForm(page, email, 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidPassword, 'register password error')
      await assertInputValue(
        page.getByLabel('Email', { exact: true }),
        email,
        'valid email value preserved',
      )
      assertEqual(
        await page
          .getByLabel('Mật khẩu', { exact: true })
          .getAttribute('aria-describedby'),
        'password-requirements password-error',
        'register password describedby',
      )
      await assertFontSize(
        page.getByRole('alert').filter({ hasText: messages.invalidPassword }),
        '13px',
        'register password error design-system size',
      )
    },
  )

  await scenario.step('registers and signs in automatically', async () => {
    await fillRegisterForm(page, email, acceptancePassword)
    await submitRegister(page)
    await waitForSignedIn(page, email)
    const landed = new URL(page.url())
    assertEqual(landed.pathname, '/notes', 'register landing path')
    assertEqual(
      landed.searchParams.get('from'),
      'guard',
      'safe next used after registration',
    )
    await assertEmptyNotes(page)
  })

  await scenario.step('shows Vietnamese Note title validation', async () => {
    await page.getByLabel('Tiêu đề', { exact: true }).fill('   ')
    await page.getByLabel('Nội dung', { exact: true }).fill('Nội dung tạm')
    const response = await submitCreateNote(page)
    await assertEqual(response.status(), 422, 'invalid note status')
    await assertText(
      page.getByText(messages.invalidTitle, { exact: true }),
      messages.invalidTitle,
      'note title error',
    )
    await assertInputValue(
      page.getByLabel('Tiêu đề', { exact: true }),
      '   ',
      'invalid title value preserved',
    )
    await assertNoteCount(page, 0)
  })

  await scenario.step('creates a Note with title and body', async () => {
    await createNoteAndWait(page, noteTitle, noteBody)
    await assertNoteCount(page, 1)
    await scenario.screenshot(page, `main-${viewport.label}-note-created`)
  })

  await scenario.step(
    'redirects signed-in auth and setup visits to Notes',
    async () => {
      for (const path of ['/login', '/register', '/setup']) {
        await page.goto(`${baseUrl}${path}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForSignedIn(page, email)
      }
    },
  )

  await scenario.step('reload keeps the session and the Note', async () => {
    await reloadSignedIn(page, email)
    await waitVisible(
      page.getByRole('heading', { name: noteTitle, exact: true }),
      'reloaded note title',
    )
    await waitVisible(page.getByText(noteBody, { exact: true }), 'reloaded note body')
    await assertNoteCount(page, 1)
  })

  await scenario.step(
    'cancels deletion without sending a DELETE request and keeps the Note',
    async () => {
      await startDelete(page, noteTitle)
      await cancelDelete(page, noteTitle)
      await page.waitForTimeout(200)
      await assertEqual(deleteRequests.length, 0, 'DELETE requests after cancel')
      await waitVisible(
        page.getByRole('heading', { name: noteTitle, exact: true }),
        'note after cancelling delete',
      )
      await assertNoteCount(page, 1)
    },
  )

  await scenario.step('confirms deletion and removes the Note', async () => {
    await startDelete(page, noteTitle)
    const response = await confirmDelete(page, noteTitle)
    await assertEqual(response.status(), 204, 'delete note status')
    await waitDetached(noteItem(page, noteTitle), 'deleted note item')
    await assertEmptyNotes(page)
    await assertEqual(deleteRequests.length, 1, 'DELETE requests after confirm')
    await scenario.screenshot(page, `main-${viewport.label}-note-deleted`)
  })

  await scenario.step('creates a Note before signing out', async () => {
    await createNoteAndWait(page, survivorTitle, survivorBody)
    await assertNoteCount(page, 1)
  })

  await scenario.step('signs out', async () => {
    await signOut(page)
  })

  await scenario.step('shows the generic sign-in error in Vietnamese', async () => {
    await page.goto(
      `${baseUrl}/login?next=${encodeURIComponent('https://evil.example/steal')}`,
      { waitUntil: 'domcontentloaded' },
    )
    await waitVisible(
      page.getByRole('heading', { name: messages.loginHeading, exact: true }),
      'login heading with unsafe next',
    )
    assertPath(page, '/login', 'unsafe next stays on login')
    await fillLoginForm(page, email, 'wrong password 123')
    await submitLogin(page)
    await waitForAlert(page, messages.invalidCredentials, 'invalid credentials error')
    await scenario.screenshot(page, `main-${viewport.label}-login-error`)
  })

  await scenario.step(
    'shows loading and disabled controls while signing in',
    async () => {
      let releaseLogin: () => void = () => undefined
      const loginGate = new Promise<void>((resolve) => {
        releaseLogin = resolve
      })
      await page.route('**/api/auth/login', async (route) => {
        await loginGate
        await route.continue()
      })
      try {
        await fillLoginForm(page, email, 'wrong password 123')
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/login',
        )
        await submitLogin(page)
        const loadingButton = page.getByRole('button', {
          name: 'Đang đăng nhập…',
          exact: true,
        })
        await waitVisible(loadingButton, 'login loading button')
        assertEqual(
          await loadingButton.isDisabled(),
          true,
          'login loading button disabled',
        )
        assertEqual(
          await loadingButton.getAttribute('aria-busy'),
          'true',
          'login loading button aria-busy',
        )
        assertEqual(
          await page
            .getByRole('button', { name: 'Đăng ký', exact: true })
            .isDisabled(),
          true,
          'login mode switch disabled while submitting',
        )
        releaseLogin()
        const response = await responsePromise
        assertEqual(response.status(), 401, 'delayed login response status')
        await waitForAlert(
          page,
          messages.invalidCredentials,
          'login error after delayed response',
        )
      } finally {
        releaseLogin()
        await page.unroute('**/api/auth/login')
      }
    },
  )

  await scenario.step('signs in again and loads the saved Note', async () => {
    await fillLoginForm(page, email, acceptancePassword)
    await submitLogin(page)
    await waitForSignedIn(page, email)
    assertEqual(new URL(page.url()).search, '', 'unsafe next ignored')
    await waitVisible(
      page.getByRole('heading', { name: survivorTitle, exact: true }),
      'note after signing in again',
    )
    await waitVisible(
      page.getByText(survivorBody, { exact: true }),
      'note body after signing in again',
    )
    await assertNoteCount(page, 1)
    await assertCount(
      page.getByRole('alert').filter({ hasText: messages.invalidCredentials }),
      0,
      'login error after success',
    )
  })
}
