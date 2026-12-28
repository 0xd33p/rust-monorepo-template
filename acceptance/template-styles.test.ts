import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from './config'

const layerOrder = '@layer template, tdb.reset, tdb.base, tdb.components;'
const sourceDir = join(repoRoot, 'frontend', 'src')
const nativeControlSelector =
  /(^|[\s>+~,(])(button|input|textarea|select)(?=$|[\s>+~,.:#\[)])/

function cssFiles(dir: string): string[] {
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

function wrapperClosesAtEnd(css: string): boolean {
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

function selectorPreludes(css: string): string[] {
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

test('every template stylesheet is fully wrapped in @layer template', () => {
  const files = cssFiles(sourceDir)
  expect(files.length).toBeGreaterThan(0)
  const unlayered: string[] = []
  for (const file of files) {
    let css = readFileSync(file, 'utf8').trim()
    if (file.endsWith('/index.css')) {
      if (!css.startsWith(`${layerOrder}\n`)) {
        unlayered.push(file)
        continue
      }
      css = css.slice(layerOrder.length).trim()
    }
    if (!wrapperClosesAtEnd(css)) {
      unlayered.push(file)
    }
  }
  expect(unlayered).toEqual([])
})

test('template stylesheets do not style native form controls', () => {
  const offending: string[] = []
  for (const file of cssFiles(sourceDir)) {
    for (const prelude of selectorPreludes(readFileSync(file, 'utf8'))) {
      for (const selector of prelude.split(',')) {
        if (nativeControlSelector.test(selector.trim())) {
          offending.push(`${file}: ${selector.trim()}`)
        }
      }
    }
  }
  expect(offending).toEqual([])
})

test('template layer is declared before design-system styles load', () => {
  const main = readFileSync(join(sourceDir, 'main.tsx'), 'utf8')
  const templateImport = main.indexOf("import './index.css'")
  const designSystemImport = main.indexOf("import '@0xd33p/ui/styles.css'")
  expect(templateImport).toBeGreaterThanOrEqual(0)
  expect(designSystemImport).toBeGreaterThan(templateImport)
})
