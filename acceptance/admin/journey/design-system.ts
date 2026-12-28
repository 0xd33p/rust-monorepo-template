import type { Locator } from 'playwright'
import { assertEqual, assertFontSize, assertFontWeight } from '../../assertions'

export async function assertDesignButton(
  button: Locator,
  label: string,
  size: 'sm' | 'md' = 'md',
): Promise<void> {
  const fontSize = size === 'sm' ? '14px' : '15px'
  await assertFontSize(button, fontSize, `${label} design-system size`)
  await assertFontWeight(button, '700', `${label} design-system weight`)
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
