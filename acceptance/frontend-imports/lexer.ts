export interface Token {
  kind: 'ident' | 'string' | 'punct'
  value: string
  literal?: boolean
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

function readLiteral(
  source: string,
  start: number,
): { value: string; end: number; closed: boolean } {
  const quote = source[start]
  let index = start + 1
  let value = ''
  while (index < source.length) {
    const current = source[index]
    if (current === '\\' && index + 1 < source.length) {
      value += source[index + 1]
      index += 2
      continue
    }
    if (current === quote) {
      return { value, end: index + 1, closed: true }
    }
    if ((current === '\n' || current === '\r') && quote !== '`') {
      break
    }
    value += current
    index++
  }
  return { value, end: start + 1, closed: false }
}

export function tokenize(source: string): Token[] {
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
      const literal = readLiteral(source, index)
      if (literal.closed) {
        tokens.push({
          kind: 'string',
          value: literal.value,
          literal: character !== '`' || !literal.value.includes('${'),
        })
      } else {
        tokens.push({ kind: 'punct', value: character })
      }
      index = literal.end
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
