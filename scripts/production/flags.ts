import type { ProductionFlags } from './types'

export const productionUsage = 'Usage: bun run production [--help]'

export function parseProductionFlags(argv: string[]): ProductionFlags {
  let help = false
  for (const argument of argv) {
    if (argument === '--help' || argument === '-h') {
      help = true
      continue
    }
    throw new Error(`Unknown argument "${argument}".`)
  }
  return { help }
}
