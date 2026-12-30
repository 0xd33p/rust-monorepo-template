import { readTsconfigAliases } from './tsconfig'
import { readViteAliases } from './vite'

export interface AliasRule {
  kind: 'pattern' | 'exact' | 'prefix'
  value: string
  replacement: string
}

export function readFrontendAliases(frontendDir: string): AliasRule[] {
  return [...readTsconfigAliases(frontendDir), ...readViteAliases(frontendDir)]
}

function applyAlias(rule: AliasRule, specifier: string): string | undefined {
  if (rule.kind === 'exact') {
    return specifier === rule.value ? rule.replacement : undefined
  }
  if (rule.kind === 'prefix') {
    if (specifier === rule.value) {
      return rule.replacement
    }
    if (specifier.startsWith(`${rule.value}/`)) {
      return rule.replacement + specifier.slice(rule.value.length)
    }
    return undefined
  }
  const star = rule.value.indexOf('*')
  const prefix = rule.value.slice(0, star)
  const suffix = rule.value.slice(star + 1)
  if (specifier.length < prefix.length + suffix.length) {
    return undefined
  }
  if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
    return undefined
  }
  const captured = specifier.slice(prefix.length, specifier.length - suffix.length)
  return rule.replacement.replace('*', captured)
}

export function matchAlias(
  specifier: string,
  aliases: AliasRule[],
): string | undefined {
  const sorted = [...aliases].sort(
    (left, right) => right.value.length - left.value.length,
  )
  for (const rule of sorted) {
    const replacement = applyAlias(rule, specifier)
    if (replacement !== undefined) {
      return replacement
    }
  }
  return undefined
}
