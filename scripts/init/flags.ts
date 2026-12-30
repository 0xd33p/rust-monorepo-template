import { errorMessage } from '../errors'
import { defineProductSpec, type ProductSpec } from '../product/spec'

export interface InitFlags {
  name: string
  routePath: string
  routeLabel: string
}

export const initUsage =
  'Usage: bun run init [--name <name>] [--route <path>] [--label <label>]'

const defaultFlags: InitFlags = {
  name: 'Sản phẩm của tôi',
  routePath: '/starter',
  routeLabel: 'Trang chính',
}

const flagNames: Record<string, keyof InitFlags> = {
  '--name': 'name',
  '--route': 'routePath',
  '--label': 'routeLabel',
}

export function parseInitFlags(argv: string[]): InitFlags {
  const values = { ...defaultFlags }
  const seen = new Set<keyof InitFlags>()
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const equals = argument.indexOf('=')
    const flag = equals === -1 ? argument : argument.slice(0, equals)
    const field = flagNames[flag]
    if (!field) {
      throw new Error(`Unknown argument "${argument}".`)
    }
    if (seen.has(field)) {
      throw new Error(`Duplicate option ${flag}.`)
    }
    seen.add(field)
    let value: string
    if (equals === -1) {
      const next = argv[index + 1]
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.`)
      }
      value = next
      index += 1
    } else {
      value = argument.slice(equals + 1)
    }
    if (value.trim() === '') {
      throw new Error(`Value for ${flag} must not be empty.`)
    }
    values[field] = value.trim()
  }
  return values
}

export function starterProductSpec(flags: InitFlags): ProductSpec {
  return defineProductSpec({
    slug: 'starter',
    name: flags.name,
    pageTitle: flags.name,
    routePath: flags.routePath,
    routeLabel: flags.routeLabel,
    permissionCode: 'starter:read',
    permissionLabel: 'Xem trang chính',
  })
}

export function parseInitCommand(argv: string[]): ProductSpec {
  try {
    return starterProductSpec(parseInitFlags(argv))
  } catch (error) {
    throw new Error(`${errorMessage(error)}\n${initUsage}`)
  }
}
