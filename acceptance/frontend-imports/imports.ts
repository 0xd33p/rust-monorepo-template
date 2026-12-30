export type ImportKind = 'static' | 'dynamic' | 'require'

export interface ParsedImport {
  kind: ImportKind
  specifier: string | null
}

interface Token {
  kind: 'ident' | 'string' | 'punct'
  value: string
}

const regexKeywords = new Set([
  'return',
  'case',
  'throw',
  'typeof',
  'void',
  'delete',
  'in',
  'of',
  'yield',
  'await',
  'else',
  'do',
  'new',
])

const regexStartPunctuation = '([{,;:=!?&|+-*%^~'

function canStartRegex(previous: Token | undefined): boolean {
  if (previous === undefined) {
    return true
  }
  if (previous.kind === 'string') {
    return false
  }
  if (previous.kind === 'ident') {
    return regexKeywords.has(previous.value)
  }
  return regexStartPunctuation.includes(previous.value)
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const character = source[index]
    if (/\s/.test(character)) {
      index++
      continue
    }
    if (character === '/' && source[index + 1] === '/') {
      index += 2
      while (index < source.length && source[index] !== '\n') {
        index++
      }
      continue
    }
    if (character === '/' && source[index + 1] === '*') {
      index += 2
      while (
        index < source.length &&
        !(source[index] === '*' && source[index + 1] === '/')
      ) {
        index++
      }
      index += 2
      continue
    }
    if (character === '/' && canStartRegex(tokens[tokens.length - 1])) {
      index++
      let inClass = false
      while (index < source.length) {
        const current = source[index]
        if (current === '\\') {
          index += 2
          continue
        }
        if (current === '[') {
          inClass = true
        } else if (current === ']') {
          inClass = false
        } else if (current === '/' && !inClass) {
          index++
          break
        } else if (current === '\n') {
          break
        }
        index++
      }
      while (index < source.length && /[a-z]/i.test(source[index])) {
        index++
      }
      tokens.push({ kind: 'punct', value: '/' })
      continue
    }
    if (character === '"' || character === "'" || character === '`') {
      const quote = character
      index++
      let value = ''
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\' && index + 1 < source.length) {
          value += source[index + 1]
          index += 2
          continue
        }
        value += source[index]
        index++
      }
      index++
      tokens.push({ kind: 'string', value })
      continue
    }
    if (/[A-Za-z_$]/.test(character)) {
      const start = index
      index++
      while (index < source.length && /[\w$]/.test(source[index])) {
        index++
      }
      tokens.push({ kind: 'ident', value: source.slice(start, index) })
      continue
    }
    tokens.push({ kind: 'punct', value: character })
    index++
  }
  return tokens
}

export function parseImportSpecifiers(source: string): ParsedImport[] {
  const tokens = tokenize(source)
  const imports: ParsedImport[] = []
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind !== 'ident') {
      continue
    }
    const previous = tokens[index - 1]
    if (token.value === 'import' && previous?.value !== '.') {
      const next = tokens[index + 1]
      if (next?.kind === 'string') {
        imports.push({ kind: 'static', specifier: next.value })
        index += 1
        continue
      }
      if (next?.value === '(') {
        const argument = tokens[index + 2]
        imports.push({
          kind: 'dynamic',
          specifier: argument?.kind === 'string' ? argument.value : null,
        })
        index += 2
        continue
      }
      if (next?.value === '.') {
        continue
      }
      for (let cursor = index + 1; cursor < tokens.length; cursor++) {
        if (tokens[cursor].value === ';') {
          break
        }
        if (
          tokens[cursor].value === 'from' &&
          tokens[cursor + 1]?.kind === 'string'
        ) {
          imports.push({
            kind: 'static',
            specifier: tokens[cursor + 1].value,
          })
          index = cursor + 1
          break
        }
      }
      continue
    }
    if (token.value === 'export' && previous?.value !== '.') {
      let cursor = index + 1
      if (tokens[cursor]?.value === 'type') {
        cursor++
      }
      if (tokens[cursor]?.value === '{') {
        let depth = 0
        let closing = -1
        for (let scan = cursor; scan < tokens.length; scan++) {
          if (tokens[scan].value === '{') {
            depth++
          } else if (tokens[scan].value === '}') {
            depth--
            if (depth === 0) {
              closing = scan
              break
            }
          }
        }
        if (
          closing !== -1 &&
          tokens[closing + 1]?.value === 'from' &&
          tokens[closing + 2]?.kind === 'string'
        ) {
          imports.push({
            kind: 'static',
            specifier: tokens[closing + 2].value,
          })
          index = closing + 2
        }
        continue
      }
      if (tokens[cursor]?.value === '*') {
        for (let scan = cursor + 1; scan < tokens.length; scan++) {
          if (tokens[scan].value === ';') {
            break
          }
          if (
            tokens[scan].value === 'from' &&
            tokens[scan + 1]?.kind === 'string'
          ) {
            imports.push({
              kind: 'static',
              specifier: tokens[scan + 1].value,
            })
            index = scan + 1
            break
          }
        }
      }
      continue
    }
    if (
      token.value === 'require' &&
      previous?.value !== '.' &&
      tokens[index + 1]?.value === '('
    ) {
      const argument = tokens[index + 2]
      imports.push({
        kind: 'require',
        specifier: argument?.kind === 'string' ? argument.value : null,
      })
      index += 2
    }
  }
  return imports
}
