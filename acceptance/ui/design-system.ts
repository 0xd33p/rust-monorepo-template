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

export async function assertDesignField(
  input: Locator,
  label: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(input, '15px', `${name} design-system size`)
  await assertFontSize(label, '14px', `${name} label design-system size`)
  await assertFontWeight(label, '700', `${name} label design-system weight`)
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

export async function assertDesignFieldError(
  error: Locator,
  name: string,
): Promise<void> {
  await assertFontSize(error, '13px', `${name} error size`)
  await assertFontWeight(error, '500', `${name} error weight`)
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
    const root = document.getElementById('root')
    if (!root) {
      return null
    }
    const style = window.getComputedStyle(root)
    return {
      backgroundColor: style.backgroundColor,
      color: style.color,
      fontFamily: style.fontFamily,
    }
  })
  assertEqual(
    actual?.backgroundColor,
    'rgb(244, 246, 243)',
    `${label} design-system root background`,
  )
  assertEqual(
    actual?.color,
    'rgb(23, 33, 27)',
    `${label} design-system root text color`,
  )
  assertEqual(
    actual?.fontFamily.includes('system-ui'),
    true,
    `${label} design-system root font family`,
  )
}
