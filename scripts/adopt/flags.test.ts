import { expect, test } from 'bun:test'
import {
  defaultTemplateRepositoryUrl,
  parseAdoptProductUrl,
  resolveTemplateUrl,
} from './flags'

test('adopt argument parsing accepts one trimmed product URL', () => {
  expect(parseAdoptProductUrl(['  https://example.com/product.git  '])).toBe(
    'https://example.com/product.git',
  )
})

test('adopt argument parsing rejects missing, empty, extra, and option arguments', () => {
  expect(() => parseAdoptProductUrl([])).toThrow(
    'Missing product repository URL',
  )
  expect(() => parseAdoptProductUrl(['   '])).toThrow(
    'Product repository URL must not be empty',
  )
  expect(() =>
    parseAdoptProductUrl([
      'https://example.com/one.git',
      'https://example.com/two.git',
    ]),
  ).toThrow('Expected exactly one product repository URL')
  expect(() => parseAdoptProductUrl(['--help'])).toThrow(
    'Unknown argument "--help"',
  )
})

test('template URL resolution uses env override, explicit override, then canonical default', () => {
  expect(resolveTemplateUrl({})).toBe(defaultTemplateRepositoryUrl)
  expect(resolveTemplateUrl({ ADOPT_TEMPLATE_URL: '   ' })).toBe(
    defaultTemplateRepositoryUrl,
  )
  expect(
    resolveTemplateUrl({
      ADOPT_TEMPLATE_URL: ' https://github.com/mirror/template.git ',
    }),
  ).toBe('https://github.com/mirror/template.git')
  expect(
    resolveTemplateUrl(
      { ADOPT_TEMPLATE_URL: 'https://github.com/env/template.git' },
      'https://github.com/explicit/template.git',
    ),
  ).toBe('https://github.com/explicit/template.git')
})
