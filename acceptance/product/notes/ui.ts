import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  waitVisible,
} from '../../assertions'
import { messages, productConfig } from '../config'
import {
  assertLoadingButton,
  assertShadcnButton,
  assertSignedInEmail,
  waitForSignedIn,
} from '../../ui'

export async function waitForNotesSignedIn(
  page: Page,
  email: string,
): Promise<void> {
  await waitForSignedIn(page, email)
  await page.waitForURL((url) => url.pathname === productConfig.homePath)
  assertPath(page, productConfig.homePath, 'product home path after sign-in')
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading',
  )
  await assertSignedInEmail(page, email, 'signed-in email')
}

function notesList(page: Page) {
  return page.getByRole('list', {
    name: messages.notesListLabel,
    exact: true,
  })
}

export function noteItem(page: Page, title: string) {
  return notesList(page)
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

function isNoteDeleteResponse(response: Response): boolean {
  return (
    response.request().method() === 'DELETE' &&
    new URL(response.url()).pathname.startsWith('/api/notes/')
  )
}

export async function confirmDelete(
  page: Page,
  title: string,
): Promise<Response> {
  const item = noteItem(page, title)
  const responsePromise = page.waitForResponse(isNoteDeleteResponse)
  await item.getByRole('button', { name: 'Xác nhận xóa', exact: true }).click()
  return responsePromise
}

export async function confirmDeleteWithLoading(
  page: Page,
  title: string,
): Promise<Response> {
  const item = noteItem(page, title)
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/notes/*', async (route) => {
    if (route.request().method() === 'DELETE') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = page.waitForResponse(isNoteDeleteResponse)
    await item
      .getByRole('button', { name: 'Xác nhận xóa', exact: true })
      .click()
    const loadingButton = item.getByRole('button', {
      name: 'Đang xóa…',
      exact: true,
    })
    await assertLoadingButton(loadingButton, 'note delete loading button')
    await assertShadcnButton(loadingButton, 'note delete loading button', 'sm')
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/notes/*')
  }
}

export async function assertEmptyNotes(page: Page): Promise<void> {
  await waitVisible(
    page.getByRole('heading', { name: messages.emptyNotesHeading, exact: true }),
    'empty notes state',
  )
  await assertCount(
    notesList(page).getByRole('listitem'),
    0,
    'visible note count',
  )
}

export async function assertNoteCount(page: Page, count: number): Promise<void> {
  await assertCount(
    notesList(page).getByRole('listitem'),
    count,
    'visible note count',
  )
}
