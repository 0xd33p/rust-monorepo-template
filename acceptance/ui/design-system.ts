import type { Locator, Page } from 'playwright'
import {
  assertEqual,
  assertFontSize,
  assertFontWeight,
  waitVisible,
} from '../assertions'

export async function assertDesignButton(
  button: Locator,
  label: string,
  size: 'sm' | 'md' = 'md',
): Promise<void> {
  const fontSize = size === 'sm' ? '14px' : '15px'
  await assertFontSize(button, fontSize, `${label} design-system size`)
  await assertFontWeight(button, '700', `${label} design-system weight`)
}

export async function assertShadcnButton(
  button: Locator,
  label: string,
  size: 'sm' | 'md' = 'md',
): Promise<void> {
  const fontSize = size === 'sm' ? '12.8px' : '14px'
  await assertFontSize(button, fontSize, `${label} shadcn size`)
  await assertFontWeight(button, '500', `${label} shadcn weight`)
}

export async function assertDesignField(
  input: Locator,
  label: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(input, '15px', `${name} design-system size`)
  await assertFontSize(label, '14px', `${name} label design-system size`)
  await assertFontWeight(label, '700', `${name} label design-system weight`)
}

export async function assertShadcnField(
  input: Locator,
  label: Locator,
  name: string,
  viewportLabel: string,
): Promise<void> {
  const inputSize = viewportLabel === '390' ? '16px' : '14px'
  await assertFontSize(input, inputSize, `${name} shadcn size`)
  await assertFontSize(label, '14px', `${name} label shadcn size`)
  await assertFontWeight(label, '500', `${name} label shadcn weight`)
}

export async function assertDesignCheckboxLabel(
  label: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(label, '14px', `${name} design-system size`)
  await assertFontWeight(label, '500', `${name} design-system weight`)
}

export async function assertDesignDescription(
  description: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(description, '13px', `${name} description size`)
  await assertFontWeight(description, '400', `${name} description weight`)
}

export async function assertShadcnDescription(
  description: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(description, '14px', `${name} shadcn description size`)
  await assertFontWeight(
    description,
    '400',
    `${name} shadcn description weight`,
  )
}

export async function assertShadcnCheckboxLabel(
  label: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(label, '14px', `${name} shadcn size`)
  await assertFontWeight(label, '500', `${name} shadcn weight`)
}

export async function assertShadcnBadge(
  badge: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(badge, '12px', `${name} shadcn badge size`)
  await assertFontWeight(badge, '500', `${name} shadcn badge weight`)
}

export async function assertDesignFieldError(
  error: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(error, '13px', `${name} error size`)
  await assertFontWeight(error, '500', `${name} error weight`)
}

export async function assertShadcnFieldError(
  error: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(error, '14px', `${name} shadcn error size`)
  await assertFontWeight(error, '400', `${name} shadcn error weight`)
}

export async function assertDescribedByText(
  control: Locator,
  expected: string,
  label: string,
): Promise<void> {
  const actual = await control.evaluate((element) => {
    const ids = (element.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter(Boolean)
    return ids
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
      .join(' | ')
  })
  assertEqual(actual, expected, label)
}

export async function assertLoadingButton(
  button: Locator,
  label: string,
): Promise<void> {
  await waitVisible(button, label)
  assertEqual(await button.isDisabled(), true, `${label} disabled`)
  assertEqual(await button.getAttribute('aria-busy'), 'true', `${label} aria-busy`)
}

export async function assertDesignRoot(
  page: Page,
  label: string,
): Promise<void> {
  const actual = await page.evaluate(() => {
    const body = document.body
    const root = document.getElementById('root')
    if (!root) {
      return null
    }
    const bodyStyle = window.getComputedStyle(body)
    const rootStyle = window.getComputedStyle(root)
    return {
      backgroundColor: bodyStyle.backgroundColor,
      color: rootStyle.color,
      fontFamily: rootStyle.fontFamily,
    }
  })
  assertEqual(
    actual?.backgroundColor,
    'oklch(1 0 0)',
    `${label} design-system root background`,
  )
  assertEqual(
    actual?.color,
    'oklch(0.145 0 0)',
    `${label} design-system root text color`,
  )
  assertEqual(
    actual?.fontFamily.includes('Geist Variable'),
    true,
    `${label} design-system root font family`,
  )
}
