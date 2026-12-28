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
