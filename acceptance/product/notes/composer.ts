import type { Page } from 'playwright'
import {
  assertEqual,
  assertInputValue,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { messages, type Viewport } from '../config'
import {
  assertDescribedByText,
  assertLoadingButton,
  assertShadcnFieldError,
  waitForAlert,
} from '../../ui'
import { assertNoteCount, fillNoteForm, submitCreateNote } from './ui'
import {
  assertNoteComposerDesignSystem,
  assertNotesShellDesignSystem,
} from './design-system'

export async function runNoteComposerSteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  noteTitle: string,
  noteBody: string,
): Promise<void> {
  const titleInput = page.getByLabel(messages.notesTitleLabel, { exact: true })
  const bodyInput = page.getByLabel(messages.notesBodyLabel, { exact: true })

  await scenario.step(
    'shows design-system Notes shell and composer controls',
    async () => {
      await assertNotesShellDesignSystem(page)
      await assertNoteComposerDesignSystem(page, viewport.label)
    },
  )

  await scenario.step('shows Vietnamese Note title validation', async () => {
    await titleInput.fill('   ')
    await bodyInput.fill('Nội dung tạm')
    const response = await submitCreateNote(page)
    assertEqual(response.status(), 422, 'invalid note status')
    await waitForAlert(page, messages.invalidTitle, 'note title error')
    await assertInputValue(titleInput, '   ', 'invalid title value preserved')
    assertEqual(
      await titleInput.getAttribute('aria-invalid'),
      'true',
      'invalid title aria-invalid',
    )
    await assertDescribedByText(
      titleInput,
      `${messages.notesTitleHint} | ${messages.invalidTitle}`,
      'invalid title describedby',
    )
    const errorAlert = page
      .getByRole('alert')
      .filter({ hasText: messages.invalidTitle })
    await assertText(errorAlert, messages.invalidTitle, 'note title error alert')
    await assertShadcnFieldError(errorAlert, 'note title')
    await assertNoteCount(page, 0)
  })

  await scenario.step('shows Vietnamese Note body validation', async () => {
    const longBody = 'a'.repeat(10_001)
    await titleInput.fill(noteTitle)
    await bodyInput.fill(longBody)
    const response = await submitCreateNote(page)
    assertEqual(response.status(), 422, 'invalid note body status')
    await waitForAlert(page, messages.invalidBody, 'note body error')
    await assertInputValue(bodyInput, longBody, 'invalid body value preserved')
    assertEqual(
      await bodyInput.getAttribute('aria-invalid'),
      'true',
      'invalid body aria-invalid',
    )
    await assertDescribedByText(
      bodyInput,
      `${messages.notesBodyHint} | ${messages.invalidBody}`,
      'invalid body describedby',
    )
    const errorAlert = page
      .getByRole('alert')
      .filter({ hasText: messages.invalidBody })
    await assertText(errorAlert, messages.invalidBody, 'note body error alert')
    await assertShadcnFieldError(errorAlert, 'note body')
    await assertNoteCount(page, 0)
  })

  await scenario.step(
    'shows Note form error and keeps values on server failure',
    async () => {
      await page.route('**/api/notes', async (route) => {
        if (route.request().method() === 'POST') {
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
        await fillNoteForm(page, 'Ghi chú lỗi', 'Nội dung lỗi')
        const response = await submitCreateNote(page)
        assertEqual(response.status(), 500, 'note form error status')
        await waitForAlert(page, messages.serverError, 'note form error')
        const errorAlert = page
          .getByRole('alert')
          .filter({ hasText: messages.serverError })
        await assertText(
          errorAlert,
          messages.serverError,
          'note form error alert',
        )
        await assertInputValue(
          titleInput,
          'Ghi chú lỗi',
          'title preserved after form error',
        )
        await assertInputValue(
          bodyInput,
          'Nội dung lỗi',
          'body preserved after form error',
        )
        assertEqual(
          await titleInput.getAttribute('aria-invalid'),
          null,
          'title aria-invalid cleared by form error',
        )
        assertEqual(
          await page
            .getByRole('button', {
              name: messages.notesCreateSubmit,
              exact: true,
            })
            .isDisabled(),
          false,
          'note create enabled after form error',
        )
      } finally {
        await page.unroute('**/api/notes')
      }
    },
  )

  await scenario.step('creates a Note with title and body', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/notes', async (route) => {
      if (
        route.request().method() === 'POST' &&
        new URL(route.request().url()).pathname === '/api/notes'
      ) {
        await gate
      }
      await route.continue()
    })
    try {
      await fillNoteForm(page, noteTitle, noteBody)
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/notes',
      )
      await page
        .getByRole('button', {
          name: messages.notesCreateSubmit,
          exact: true,
        })
        .click()
      const loadingButton = page.getByRole('button', {
        name: messages.notesCreateLoading,
        exact: true,
      })
      await assertLoadingButton(loadingButton, 'note create loading button')
      release()
      const response = await responsePromise
      assertEqual(response.status(), 201, 'create note status')
    } finally {
      release()
      await page.unroute('**/api/notes')
    }
    await waitVisible(
      page.getByRole('heading', { name: noteTitle, exact: true }),
      `created note "${noteTitle}"`,
    )
    await waitVisible(
      page.getByText(noteBody, { exact: true }),
      `created note body "${noteTitle}"`,
    )
    await assertInputValue(titleInput, '', 'title cleared after create')
    await assertInputValue(bodyInput, '', 'body cleared after create')
    await assertNoteCount(page, 1)
    await scenario.screenshot(page, `main-${viewport.label}-note-created`)
  })
}
