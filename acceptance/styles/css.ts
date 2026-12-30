import { readdirSync } from 'node:fs'
import { join } from 'node:path'

export const nativeControlSelector =
  /(^|[\s>+~,(])(button|input|textarea|select)(?=$|[\s>+~,.:#\[)])/

export function cssFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...cssFiles(path))
    } else if (entry.name.endsWith('.css')) {
      files.push(path)
    }
  }
  return files.sort()
}

export function wrapperClosesAtEnd(css: string): boolean {
  if (!css.startsWith('@layer template {')) {
    return false
  }
  let depth = 0
  let quote: string | null = null
  let inComment = false
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index]
    const next = css[index + 1]
    if (inComment) {
      if (char === '*' && next === '/') {
        inComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      if (char === '\\') {
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '/' && next === '*') {
      inComment = true
      index += 1
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index === css.length - 1
      }
    }
  }
  return false
}

export function selectorPreludes(css: string): string[] {
  const preludes: string[] = []
  let buffer = ''
  let quote: string | null = null
  let inComment = false
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index]
    const next = css[index + 1]
    if (inComment) {
      if (char === '*' && next === '/') {
        inComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      buffer += char
      if (char === '\\') {
        buffer += next
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '/' && next === '*') {
      inComment = true
      index += 1
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      buffer += char
    } else if (char === '{') {
      const prelude = buffer.trim()
      if (prelude && !prelude.startsWith('@')) {
        preludes.push(prelude)
      }
      buffer = ''
    } else if (char === '}' || char === ';') {
      buffer = ''
    } else {
      buffer += char
    }
  }
  return preludes
}
