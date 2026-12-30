import type { Page } from 'playwright'
import { assertEqual, waitVisible } from '../../assertions'
import { messages } from '../config'
import {
  assertDescribedByText,
  assertLoadingButton,
  assertShadcnButton,
  assertShadcnDescription,
  assertShadcnField,
  closeSidebar,
  openSidebar,
  productNavigation,
} from '../../ui'
import { noteItem } from './ui'

export async function assertNotesShellDesignSystem(page: Page): Promise<void> {
  await openSidebar(page)
  const changePassword = productNavigation(page).getByRole('link', {
    name: messages.changeLink,
    exact: true,
  })
  await waitVisible(changePassword, 'notes change password link')
  assertEqual(
    await changePassword.getAttribute('href'),
    '/change-password',
    'notes change password link href',
  )
  await closeSidebar(page)
}

export async function assertNoteComposerDesignSystem(
  page: Page,
  viewportLabel: string,
): Promise<void> {
  const titleInput = page.getByLabel(messages.notesTitleLabel, { exact: true })
  const titleLabel = page
    .getByText(messages.notesTitleLabel, { exact: true })
    .first()
  await assertShadcnField(titleInput, titleLabel, 'note title input', viewportLabel)
  const titleDescription = page.getByText(messages.notesTitleHint, {
    exact: true,
  })
  await assertShadcnDescription(titleDescription, 'note title hint')
  await assertDescribedByText(
    titleInput,
    messages.notesTitleHint,
    'note title hint describedby',
  )

  const bodyInput = page.getByLabel(messages.notesBodyLabel, { exact: true })
  const bodyLabel = page
    .getByText(messages.notesBodyLabel, { exact: true })
    .first()
  assertEqual(
    await bodyInput.evaluate((element) => element.tagName),
    'TEXTAREA',
    'note body control tag',
  )
  await assertShadcnField(bodyInput, bodyLabel, 'note body textarea', viewportLabel)
  const bodyDescription = page.getByText(messages.notesBodyHint, {
    exact: true,
  })
  await assertShadcnDescription(bodyDescription, 'note body hint')
  await assertDescribedByText(
    bodyInput,
    messages.notesBodyHint,
    'note body hint describedby',
  )

  await assertShadcnButton(
    page.getByRole('button', {
      name: messages.notesCreateSubmit,
      exact: true,
    }),
    'note create submit',
  )
}

export async function assertNoteItemDesignSystem(
  page: Page,
  title: string,
): Promise<void> {
  const item = noteItem(page, title)
  await assertShadcnButton(
    item.getByRole('button', { name: 'Xóa', exact: true }),
    'note delete button',
    'sm',
  )
}

export async function assertNoteDeleteConfirmationDesignSystem(
  page: Page,
  title: string,
): Promise<void> {
  const item = noteItem(page, title)
  await assertShadcnButton(
    item.getByRole('button', { name: 'Xác nhận xóa', exact: true }),
    'note confirm delete button',
    'sm',
  )
  await assertShadcnButton(
    item.getByRole('button', { name: 'Hủy', exact: true }),
    'note delete cancel button',
    'sm',
  )
}
