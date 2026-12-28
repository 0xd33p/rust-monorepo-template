import type { Page } from 'playwright'
import {
  assertEqual,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../assertions'
import { baseUrl, type Viewport } from '../config'
import {
  assertEmptyNotes,
  assertNoteCount,
  cancelDelete,
  confirmDelete,
  createNoteAndWait,
  noteItem,
  reloadSignedIn,
  startDelete,
  waitForSignedIn,
} from '../ui'

interface NoteJourneyOptions {
  email: string
  noteTitle: string
  noteBody: string
  survivorTitle: string
  survivorBody: string
}

export async function runNotesJourneySteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  options: NoteJourneyOptions,
): Promise<void> {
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
    'redirects signed-in auth and setup visits to Notes',
    async () => {
      for (const path of ['/login', '/register', '/setup']) {
        await page.goto(`${baseUrl}${path}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForSignedIn(page, options.email)
      }
    },
  )

  await scenario.step('reload keeps the session and the Note', async () => {
    await reloadSignedIn(page, options.email)
    await waitVisible(
      page.getByRole('heading', { name: options.noteTitle, exact: true }),
      'reloaded note title',
    )
    await waitVisible(
      page.getByText(options.noteBody, { exact: true }),
      'reloaded note body',
    )
    await assertNoteCount(page, 1)
  })

  await scenario.step(
    'cancels deletion without sending a DELETE request and keeps the Note',
    async () => {
      await startDelete(page, options.noteTitle)
      await cancelDelete(page, options.noteTitle)
      await page.waitForTimeout(200)
      await assertEqual(deleteRequests.length, 0, 'DELETE requests after cancel')
      await waitVisible(
        page.getByRole('heading', { name: options.noteTitle, exact: true }),
        'note after cancelling delete',
      )
      await assertNoteCount(page, 1)
    },
  )

  await scenario.step('confirms deletion and removes the Note', async () => {
    await startDelete(page, options.noteTitle)
    const response = await confirmDelete(page, options.noteTitle)
    await assertEqual(response.status(), 204, 'delete note status')
    await waitDetached(noteItem(page, options.noteTitle), 'deleted note item')
    await assertEmptyNotes(page)
    await assertEqual(deleteRequests.length, 1, 'DELETE requests after confirm')
    await scenario.screenshot(page, `main-${viewport.label}-note-deleted`)
  })

  await scenario.step('creates a Note before signing out', async () => {
    await createNoteAndWait(
      page,
      options.survivorTitle,
      options.survivorBody,
    )
    await assertNoteCount(page, 1)
  })
}
