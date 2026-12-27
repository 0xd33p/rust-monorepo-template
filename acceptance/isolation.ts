import type { Browser, BrowserContext, Page } from 'playwright'
import {
  AcceptanceRun,
  assertCount,
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from './assertions'
import { acceptancePassword, baseUrl } from './config'
import {
  assertEmptyNotes,
  assertNoteCount,
  createNoteAndWait,
  openApp,
  registerAndWait,
} from './ui'

export async function runIsolation(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
): Promise<void> {
  await run.runScenario('isolation', async (scenario) => {
    const contextA = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      baseURL: baseUrl,
    })
    const contextB = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      baseURL: baseUrl,
    })

    try {
      const pageA = await contextA.newPage()
      const pageB = await contextB.newPage()
      const emailA = `isolation-a-${runId}@example.com`
      const emailB = `isolation-b-${runId}@example.com`
      const titleA = `Ghi chú A ${runId}`
      const titleB = `Ghi chú B ${runId}`
      const bodyA = 'Nội dung riêng của người dùng A.'
      const bodyB = 'Nội dung riêng của người dùng B.'

      await scenario.step('registers two Users in isolated contexts', async () => {
        await openApp(pageA)
        await registerAndWait(pageA, emailA, acceptancePassword)
        await openApp(pageB)
        await registerAndWait(pageB, emailB, acceptancePassword)
        await assertEmptyNotes(pageA)
        await assertEmptyNotes(pageB)
        await assertSeparateSessionCookies(contextA, contextB)
      })

      const noteA = await stepCreateNote(
        scenario,
        pageA,
        titleA,
        bodyA,
        'User A creates a Note',
      )

      await scenario.step(
        'User B sees an empty list and creates only their own Note',
        async () => {
          await pageB.reload({ waitUntil: 'domcontentloaded' })
          await waitVisible(
            pageB.getByRole('heading', {
              name: 'Tạo ghi chú',
              exact: true,
            }),
            'User B notes heading',
          )
          await assertCount(
            pageB.getByRole('heading', { name: titleA, exact: true }),
            0,
            'User B sees User A note',
          )
          await assertEmptyNotes(pageB)
        },
      )

      await stepCreateNote(
        scenario,
        pageB,
        titleB,
        bodyB,
        'User B creates a Note',
      )

      await scenario.step('each User sees only their own Note', async () => {
        await assertText(
          pageB.getByText(emailB, { exact: true }),
          emailB,
          'User B email',
        )
        await assertCount(
          pageB.getByRole('heading', { name: titleA, exact: true }),
          0,
          'User B sees User A note',
        )
        await assertNoteCount(pageB, 1)

        await pageA.reload({ waitUntil: 'domcontentloaded' })
        await waitVisible(
          pageA.getByRole('heading', { name: titleA, exact: true }),
          'User A note after reload',
        )
        await assertText(
          pageA.getByText(emailA, { exact: true }),
          emailA,
          'User A email',
        )
        await assertCount(
          pageA.getByRole('heading', { name: titleB, exact: true }),
          0,
          'User A sees User B note',
        )
        await assertNoteCount(pageA, 1)
        await scenario.screenshot(pageA, 'isolation-1440-user-a')
        await scenario.screenshot(pageB, 'isolation-1440-user-b')
      })

      await scenario.step(
        "User B cannot delete User A's Note",
        async () => {
          const result = await deleteNoteFromPage(pageB, noteA.id)
          assertEqual(result.status, 404, 'foreign delete status')
          assertEqual(result.code, 'not_found', 'foreign delete error code')
          await pageA.reload({ waitUntil: 'domcontentloaded' })
          await waitVisible(
            pageA.getByRole('heading', { name: titleA, exact: true }),
            'User A note after foreign delete attempt',
          )
          await assertNoteCount(pageA, 1)
          await pageB.reload({ waitUntil: 'domcontentloaded' })
          await waitVisible(
            pageB.getByRole('heading', { name: titleB, exact: true }),
            'User B note after delete attempt',
          )
          await assertNoteCount(pageB, 1)
        },
      )
    } finally {
      await contextA.close()
      await contextB.close()
    }
  })
}

async function stepCreateNote(
  scenario: Scenario,
  page: Page,
  title: string,
  body: string,
  name: string,
): Promise<{ id: string }> {
  let created: { id: string } | undefined
  await scenario.step(name, async () => {
    created = await createNoteAndWait(page, title, body)
    await waitVisible(
      page.getByRole('heading', { name: title, exact: true }),
      `created note "${title}"`,
    )
  })
  if (!created) {
    throw new Error(`${name} did not return a created note`)
  }
  return created
}

async function assertSeparateSessionCookies(
  contextA: BrowserContext,
  contextB: BrowserContext,
): Promise<void> {
  const cookiesA = await contextA.cookies()
  const cookiesB = await contextB.cookies()
  const sessionA = cookiesA.find((cookie) => cookie.name === 'session')
  const sessionB = cookiesB.find((cookie) => cookie.name === 'session')
  if (!sessionA || !sessionB) {
    throw new Error('both isolated contexts should have a session cookie')
  }
  if (sessionA.value === sessionB.value) {
    throw new Error('isolated contexts unexpectedly share a session cookie')
  }
  assertEqual(sessionA.httpOnly, true, 'User A session cookie HttpOnly')
  assertEqual(sessionB.httpOnly, true, 'User B session cookie HttpOnly')
  assertEqual(sessionA.sameSite, 'Lax', 'User A session cookie SameSite')
  assertEqual(sessionB.sameSite, 'Lax', 'User B session cookie SameSite')
}

async function deleteNoteFromPage(
  page: Page,
  id: string,
): Promise<{ status: number; code: string }> {
  return page.evaluate(async (noteId) => {
    const response = await fetch(`/api/notes/${noteId}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'X-CSRF': '1' },
    })
    const body = (await response.json()) as {
      error?: { code?: string }
    }
    return { status: response.status, code: body.error?.code ?? '' }
  }, id)
}
