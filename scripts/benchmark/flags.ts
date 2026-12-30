import type { BenchmarkFlags, BenchmarkSection } from './types'

export const benchmarkUsage =
  'Usage: bun run benchmark [--only inner-loop|onboarding] [--help]'

const sectionNames: BenchmarkSection[] = ['inner-loop', 'onboarding']

function parseSection(value: string): BenchmarkSection {
  const section = sectionNames.find((name) => name === value)
  if (!section) {
    throw new Error(
      `Unknown benchmark section "${value}". Expected inner-loop or onboarding.`,
    )
  }
  return section
}

export function parseBenchmarkFlags(argv: string[]): BenchmarkFlags {
  let only: BenchmarkSection | undefined
  let help = false
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--help' || argument === '-h') {
      help = true
      continue
    }
    const equals = argument.indexOf('=')
    const flag = equals === -1 ? argument : argument.slice(0, equals)
    if (flag !== '--only') {
      throw new Error(`Unknown argument "${argument}".`)
    }
    if (only !== undefined) {
      throw new Error('Duplicate option --only.')
    }
    let value: string
    if (equals === -1) {
      const next = argv[index + 1]
      if (next === undefined || next.startsWith('--')) {
        throw new Error('Missing value for --only.')
      }
      value = next
      index += 1
    } else {
      value = argument.slice(equals + 1)
    }
    if (value.trim() === '') {
      throw new Error('Value for --only must not be empty.')
    }
    only = parseSection(value.trim())
  }
  return {
    sections: only ? [only] : [...sectionNames],
    help,
  }
}
