import { expect, test } from 'bun:test'
import { parseBenchmarkFlags } from './flags'

test('defaults to measuring both inner loop and onboarding', () => {
  expect(parseBenchmarkFlags([])).toEqual({
    sections: ['inner-loop', 'onboarding'],
    help: false,
  })
})

test('--only selects one section in space and equals forms', () => {
  expect(parseBenchmarkFlags(['--only', 'inner-loop'])).toEqual({
    sections: ['inner-loop'],
    help: false,
  })
  expect(parseBenchmarkFlags(['--only=onboarding'])).toEqual({
    sections: ['onboarding'],
    help: false,
  })
})

test('--help is reported without affecting defaults', () => {
  expect(parseBenchmarkFlags(['--help'])).toEqual({
    sections: ['inner-loop', 'onboarding'],
    help: true,
  })
})

test('rejects unknown, duplicate, missing, empty, and unknown section options', () => {
  expect(() => parseBenchmarkFlags(['--fast'])).toThrow(
    'Unknown argument "--fast".',
  )
  expect(() =>
    parseBenchmarkFlags(['--only', 'inner-loop', '--only', 'onboarding']),
  ).toThrow('Duplicate option --only.')
  expect(() => parseBenchmarkFlags(['--only'])).toThrow(
    'Missing value for --only.',
  )
  expect(() => parseBenchmarkFlags(['--only', '--help'])).toThrow(
    'Missing value for --only.',
  )
  expect(() => parseBenchmarkFlags(['--only='])).toThrow(
    'Value for --only must not be empty.',
  )
  expect(() => parseBenchmarkFlags(['--only', 'checks'])).toThrow(
    'Unknown benchmark section "checks". Expected inner-loop or onboarding.',
  )
})
