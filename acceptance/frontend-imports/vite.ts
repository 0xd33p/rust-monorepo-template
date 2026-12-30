import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { AliasRule } from './aliases'

function parseAliasKey(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function splitTopLevel(text: string, delimiter: string): string[] {
  const parts: string[] = []
  let start = 0
  let depth = 0
  let quote: string | undefined
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (quote !== undefined) {
      if (character === '\\') {
        index++
        continue
      }
      if (character === quote) {
        quote = undefined
      }
      continue
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character
      continue
    }
    if ('([{'.includes(character)) {
      depth++
    } else if (')]}'.includes(character)) {
      depth--
    } else if (character === delimiter && depth === 0) {
      parts.push(text.slice(start, index).trim())
      start = index + 1
    }
  }
  const tail = text.slice(start).trim()
  if (tail.length > 0) {
    parts.push(tail)
  }
  return parts.filter((part) => part.length > 0)
}

function findTopLevelColon(text: string): number {
  let depth = 0
  let quote: string | undefined
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (quote !== undefined) {
      if (character === '\\') {
        index++
        continue
      }
      if (character === quote) {
        quote = undefined
      }
      continue
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character
      continue
    }
    if ('([{'.includes(character)) {
      depth++
    } else if (')]}'.includes(character)) {
      depth--
    } else if (character === ':' && depth === 0) {
      return index
    }
  }
  return -1
}

function extractBalanced(source: string, start: number): string | undefined {
  const open = source[start]
  const close = open === '{' ? '}' : ']'
  let depth = 0
  let quote: string | undefined
  for (let index = start; index < source.length; index++) {
    const character = source[index]
    if (quote !== undefined) {
      if (character === '\\') {
        index++
        continue
      }
      if (character === quote) {
        quote = undefined
      }
      continue
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character
      continue
    }
    if (character === open) {
      depth++
    } else if (character === close) {
      depth--
      if (depth === 0) {
        return source.slice(start + 1, index)
      }
    }
  }
  return undefined
}

function viteReplacement(
  expression: string,
  frontendDir: string,
): string | undefined {
  const urlMatch = expression.match(
    /new\s+URL\(\s*(['"])(.*?)\1\s*,\s*import\.meta\.url\s*\)/,
  )
  if (urlMatch !== null) {
    return resolve(frontendDir, urlMatch[2])
  }
  const resolveMatch = expression.match(
    /\bresolve\([^)]*?,\s*(['"])(.*?)\1\s*\)/,
  )
  if (resolveMatch !== null) {
    return resolve(frontendDir, resolveMatch[2])
  }
  const stringMatch = expression.match(/^(['"])(.*?)\1$/)
  if (stringMatch !== null) {
    return resolve(frontendDir, stringMatch[2])
  }
  return undefined
}

function prefixRule(key: string, replacement: string): AliasRule {
  return {
    kind: 'prefix',
    value: key.replace(/\/+$/, ''),
    replacement: replacement.replace(/\/+$/, ''),
  }
}

function readArrayEntry(
  entry: string,
  frontendDir: string,
): AliasRule | undefined {
  const trimmed = entry.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    throw new Error(`Unable to parse vite alias entry "${entry}"`)
  }
  const fields = extractBalanced(trimmed, 0)
  if (fields === undefined) {
    throw new Error(`Unable to parse vite alias entry "${entry}"`)
  }
  let find: string | undefined
  let replacementExpression: string | undefined
  for (const field of splitTopLevel(fields, ',')) {
    const colon = findTopLevelColon(field)
    if (colon === -1) {
      continue
    }
    const key = parseAliasKey(field.slice(0, colon))
    const value = field.slice(colon + 1).trim()
    if (key === 'find') {
      find = parseAliasKey(value)
    }
    if (key === 'replacement') {
      replacementExpression = value
    }
  }
  if (find === undefined || replacementExpression === undefined) {
    throw new Error(`Unable to parse vite alias entry "${entry}"`)
  }
  const replacement = viteReplacement(replacementExpression, frontendDir)
  if (replacement === undefined) {
    throw new Error(`Unable to parse vite alias entry "${entry}"`)
  }
  return prefixRule(find, replacement)
}

export function readViteAliases(frontendDir: string): AliasRule[] {
  const configPath = join(frontendDir, 'vite.config.ts')
  if (!existsSync(configPath)) {
    return []
  }
  const source = readFileSync(configPath, 'utf8')
  const match = /\balias\s*:/.exec(source)
  if (match === null) {
    return []
  }
  let cursor = match.index + match[0].length
  while (cursor < source.length && /\s/.test(source[cursor])) {
    cursor++
  }
  const open = source[cursor]
  if (open !== '{' && open !== '[') {
    return []
  }
  const body = extractBalanced(source, cursor)
  if (body === undefined) {
    throw new Error('Unable to parse vite alias configuration')
  }
  const rules: AliasRule[] = []
  for (const entry of splitTopLevel(body, ',')) {
    if (open === '[') {
      const rule = readArrayEntry(entry, frontendDir)
      if (rule !== undefined) {
        rules.push(rule)
      }
      continue
    }
    const colon = findTopLevelColon(entry)
    if (colon === -1) {
      throw new Error(`Unable to parse vite alias entry "${entry}"`)
    }
    const key = parseAliasKey(entry.slice(0, colon))
    const replacement = viteReplacement(
      entry.slice(colon + 1).trim(),
      frontendDir,
    )
    if (replacement === undefined) {
      throw new Error(`Unable to parse vite alias entry "${entry}"`)
    }
    rules.push(prefixRule(key, replacement))
  }
  return rules
}
