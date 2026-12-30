import { errorMessage } from '../errors'
import { defineProductSpec, type ProductSpec } from '../product/spec'

export interface FeatureFlags {
  slug: string
  label?: string
}

export const featureUsage =
  'Usage: bun run feature:new <slug> [--label <label>]'

const optionName = '--label'

const reservedRustKeywords = new Set([
  'abstract',
  'as',
  'async',
  'await',
  'become',
  'box',
  'break',
  'const',
  'continue',
  'crate',
  'do',
  'dyn',
  'else',
  'enum',
  'extern',
  'false',
  'final',
  'fn',
  'for',
  'gen',
  'if',
  'impl',
  'in',
  'let',
  'loop',
  'macro',
  'match',
  'mod',
  'move',
  'mut',
  'override',
  'priv',
  'pub',
  'ref',
  'return',
  'self',
  'static',
  'struct',
  'super',
  'trait',
  'true',
  'try',
  'type',
  'typeof',
  'unsafe',
  'unsized',
  'use',
  'virtual',
  'where',
  'while',
  'yield',
])

export function deriveFeatureLabel(slug: string): string {
  const words = slug.replace(/_/g, ' ')
  return words === ''
    ? slug
    : `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

function parseFeatureFlags(argv: string[]): FeatureFlags {
  let slug: string | undefined
  let label: string | undefined
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const equals = argument.indexOf('=')
    const flag = equals === -1 ? argument : argument.slice(0, equals)
    if (argument === optionName || flag === optionName) {
      if (label !== undefined) {
        throw new Error(`Duplicate option ${optionName}.`)
      }
      let value: string
      if (equals === -1) {
        const next = argv[index + 1]
        if (next === undefined || next.startsWith('--')) {
          throw new Error(`Missing value for ${optionName}.`)
        }
        value = next
        index += 1
      } else {
        value = argument.slice(equals + 1)
      }
      if (value.trim() === '') {
        throw new Error(`Value for ${optionName} must not be empty.`)
      }
      label = value.trim()
      continue
    }
    if (argument.startsWith('--')) {
      throw new Error(`Unknown option "${argument}".`)
    }
    if (slug !== undefined) {
      throw new Error(`Unexpected argument "${argument}".`)
    }
    if (argument.trim() === '') {
      throw new Error('Feature slug must not be empty.')
    }
    slug = argument.trim()
  }
  if (slug === undefined) {
    throw new Error('Missing feature slug.')
  }
  return { slug, label }
}

function lowercaseFirst(value: string): string {
  return `${value.charAt(0).toLowerCase()}${value.slice(1)}`
}

export function featureProductSpec(flags: FeatureFlags): ProductSpec {
  if (reservedRustKeywords.has(flags.slug)) {
    throw new Error(
      `Feature slug ${flags.slug} is a reserved Rust keyword`,
    )
  }
  const label = flags.label ?? deriveFeatureLabel(flags.slug)
  return defineProductSpec({
    slug: flags.slug,
    name: label,
    pageTitle: label,
    routePath: `/${flags.slug.replace(/_/g, '-')}`,
    routeLabel: label,
    permissionCode: `${flags.slug}:read`,
    permissionLabel: `Xem ${lowercaseFirst(label)}`,
  })
}

export function parseFeatureCommand(argv: string[]): ProductSpec {
  try {
    return featureProductSpec(parseFeatureFlags(argv))
  } catch (error) {
    throw new Error(`${errorMessage(error)}\n${featureUsage}`)
  }
}
