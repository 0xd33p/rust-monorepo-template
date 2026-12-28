import type { Page } from 'playwright'
import {
  assertEqual,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { baseUrl } from '../../config'
import { messages, type Viewport } from '../config'
import {
  assertDesignButton,
  reloadSignedIn,
  waitForAlert,
} from '../../ui'
import {
  assertEmptyNotes,
  assertNoteCount,
  cancelDelete,
  confirmDelete,
  confirmDeleteWithLoading,
  createNoteAndWait,
  noteItem,
  startDelete,
  waitForNotesSignedIn,
} from './ui'
import {
  assertNoteDeleteConfirmationDesignSystem,
  assertNoteItemDesignSystem,
} from './design-system'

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
        await waitForNotesSignedIn(page, options.email)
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
    await assertNoteItemDesignSystem(page, options.noteTitle)
  })

  await scenario.step(
    'cancels deletion without sending a DELETE request and keeps the Note',
    async () => {
      await startDelete(page, options.noteTitle)
      await assertNoteDeleteConfirmationDesignSystem(page, options.noteTitle)
      await scenario.screenshot(
        page,
        `main-${viewport.label}-note-delete-confirm`,
      )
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

  await scenario.step(
    'shows Note delete error state and keeps the Note',
    async () => {
      await startDelete(page, options.noteTitle)
      await page.route('**/api/notes/*', async (route) => {
        if (route.request().method() === 'DELETE') {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { code: 'internal_error', message: 'Internal error' },
            }),
          })
          return
        }
        await route.continue()
      })
      try {
        const response = await confirmDelete(page, options.noteTitle)
        await assertEqual(response.status(), 500, 'delete note failure status')
      } finally {
        await page.unroute('**/api/notes/*')
      }
      await waitForAlert(page, messages.serverError, 'note delete error alert')
      const item = noteItem(page, options.noteTitle)
      await waitVisible(
        item.getByRole('heading', { name: options.noteTitle, exact: true }),
        'note after delete error',
      )
      await assertNoteCount(page, 1)
      const confirmButton = item.getByRole('button', {
        name: 'Xác nhận xóa',
        exact: true,
      })
      await assertDesignButton(
        confirmButton,
        'note confirm delete after error',
        'sm',
      )
      assertEqual(
        await confirmButton.isDisabled(),
        false,
        'note confirm enabled after error',
      )
      const cancelButton = item.getByRole('button', { name: 'Hủy', exact: true })
      await assertDesignButton(
        cancelButton,
        'note cancel delete after error',
        'sm',
      )
      assertEqual(
        await cancelButton.isDisabled(),
        false,
        'note cancel enabled after error',
      )
      assertEqual(
        deleteRequests.length,
        1,
        'DELETE requests after failed delete',
      )
      await scenario.screenshot(
        page,
        `main-${viewport.label}-note-delete-error`,
      )
      await cancelDelete(page, options.noteTitle)
    },
  )

  await scenario.step('confirms deletion and removes the Note', async () => {
    await startDelete(page, options.noteTitle)
    const response = await confirmDeleteWithLoading(page, options.noteTitle)
    await assertEqual(response.status(), 204, 'delete note status')
    await waitDetached(noteItem(page, options.noteTitle), 'deleted note item')
    await assertEmptyNotes(page)
    await assertEqual(deleteRequests.length, 2, 'DELETE requests after confirm')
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
