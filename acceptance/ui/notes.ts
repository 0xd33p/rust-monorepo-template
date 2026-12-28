import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
} from '../assertions'
import { messages } from '../config'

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
  await page
    .getByLabel(messages.notesTitleLabel, { exact: true })
    .fill(title)
  await page.getByLabel(messages.notesBodyLabel, { exact: true }).fill(body)
}

export async function submitCreateNote(page: Page): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/notes',
  )
  await page
    .getByRole('button', { name: messages.notesCreateSubmit, exact: true })
    .click()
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
