import { expect, test } from 'bun:test'
import { parseProductionFlags, productionUsage } from './flags'

test('defaults to running the smoke and reports help', () => {
  expect(parseProductionFlags([])).toEqual({ help: false })
  expect(parseProductionFlags(['--help'])).toEqual({ help: true })
  expect(parseProductionFlags(['-h'])).toEqual({ help: true })
  expect(productionUsage).toBe('Usage: bun run production [--help]')
})

test('rejects unknown arguments and flags', () => {
  expect(() => parseProductionFlags(['--only', 'standalone'])).toThrow(
    'Unknown argument "--only".',
  )
  expect(() => parseProductionFlags(['extra'])).toThrow(
    'Unknown argument "extra".',
  )
})
