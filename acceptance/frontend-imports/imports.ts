import { tokenize, type Token } from './lexer'

export type ImportKind = 'static' | 'dynamic' | 'require'

export interface ParsedImport {
  kind: ImportKind
  specifier: string | null
}

function dynamicSpecifier(token: Token | undefined): string | null {
  return token?.kind === 'string' && token.literal !== false
    ? token.value
    : null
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
        imports.push({
          kind: 'dynamic',
          specifier: dynamicSpecifier(tokens[index + 2]),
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
      imports.push({
        kind: 'require',
        specifier: dynamicSpecifier(tokens[index + 2]),
      })
      index += 2
    }
  }
  return imports
}
