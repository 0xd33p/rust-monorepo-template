export function lineIndentAt(source: string, index: number): string {
  const start = source.lastIndexOf('\n', index - 1) + 1
  return source.slice(start, index).match(/^[ \t]*/)?.[0] ?? ''
}

export function findClosingBrace(source: string, openIndex: number): number {
  let depth = 0
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === '{') {
      depth += 1
    } else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }
  throw new Error(`Source is missing a closing brace after index ${openIndex}`)
}

function insertBraceContent(
  source: string,
  openIndex: number,
  closeIndex: number,
  entry: string,
  closeIndentFallback: string,
  entryIndentFallback: string,
): string {
  const inner = source.slice(openIndex + 1, closeIndex)
  const lastNewline = inner.lastIndexOf('\n')
  if (lastNewline === -1) {
    const existing = inner.trim().replace(/,\s*$/, '')
    const body = existing
      ? `\n${entryIndentFallback}${existing},\n${entryIndentFallback}${entry},\n${closeIndentFallback}`
      : `\n${entryIndentFallback}${entry},\n${closeIndentFallback}`
    return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
  }
  const closeIndent = inner.slice(lastNewline + 1)
  let content = inner.slice(0, lastNewline).trimEnd()
  const entryIndent =
    content.match(/\n([ \t]+)\S/)?.[1] ?? entryIndentFallback
  if (content !== '' && !content.endsWith(',')) {
    content = `${content},`
  }
  const body =
    content === ''
      ? `\n${entryIndent}${entry},\n${closeIndent}`
      : `${content}\n${entryIndent}${entry},\n${closeIndent}`
  return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
}

export function insertEnumVariant(
  source: string,
  enumName: string,
  variant: string,
): string {
  const marker = `pub enum ${enumName} {`
  const markerIndex = source.indexOf(marker)
  if (markerIndex === -1) {
    throw new Error(`Source is missing ${marker}`)
  }
  const openIndex = source.indexOf('{', markerIndex)
  const closeIndex = findClosingBrace(source, openIndex)
  const closeIndent = lineIndentAt(source, markerIndex)
  return insertBraceContent(
    source,
    openIndex,
    closeIndex,
    variant,
    closeIndent,
    `${closeIndent}    `,
  )
}

export function replaceAllArray(source: string, variant: string): string {
  const marker = 'pub const ALL:'
  const markerIndex = source.indexOf(marker)
  if (markerIndex === -1) {
    throw new Error('Source is missing the Product ALL array')
  }
  const equalsIndex = source.indexOf('=', markerIndex)
  const openIndex = source.indexOf('[', equalsIndex)
  let depth = 0
  let closeIndex = -1
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === '[') {
      depth += 1
    } else if (source[index] === ']') {
      depth -= 1
      if (depth === 0) {
        closeIndex = index
        break
      }
    }
  }
  if (closeIndex === -1) {
    throw new Error('Source has an unterminated Product ALL array')
  }
  const entries = source
    .slice(openIndex + 1, closeIndex)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const newEntry = `Self::${variant}`
  if (entries.includes(newEntry)) {
    throw new Error(`Product ALL array already contains ${variant}`)
  }
  entries.push(newEntry)
  const start = source.lastIndexOf('\n', markerIndex - 1) + 1
  const indent = lineIndentAt(source, markerIndex)
  const inner = entries.join(', ')
  const arrayLiteral = `[${inner}]`
  const assignment = `${indent}${marker} [Self; ${entries.length}]`
  const oneLine = `${assignment} = ${arrayLiteral};`
  const replacement =
    inner.length <= 60 && oneLine.length <= 100
      ? oneLine
      : inner.length <= 60
        ? `${assignment} =\n${indent}    ${arrayLiteral};`
        : `${assignment} = [\n${entries
            .map((entry) => `${indent}    ${entry},`)
            .join('\n')}\n${indent}];`
  const afterIndex =
    source[closeIndex + 1] === ';' ? closeIndex + 2 : closeIndex + 1
  return `${source.slice(0, start)}${replacement}${source.slice(afterIndex)}`
}

export function appendMatchArm(
  source: string,
  methodName: string,
  arm: string,
): string {
  const marker = `fn ${methodName}(self)`
  const markerIndex = source.indexOf(marker)
  if (markerIndex === -1) {
    throw new Error(`Source is missing ${marker}`)
  }
  const matchIndex = source.indexOf('match self {', markerIndex)
  if (matchIndex === -1) {
    throw new Error(`Source is missing match self for ${methodName}`)
  }
  const openIndex = source.indexOf('{', matchIndex)
  const closeIndex = findClosingBrace(source, openIndex)
  const inner = source.slice(openIndex + 1, closeIndex)
  const lastNewline = inner.lastIndexOf('\n')
  if (lastNewline === -1) {
    const existing = inner.trim()
    const indent = `${lineIndentAt(source, matchIndex)}    `
    const content = existing.endsWith(',') ? existing : `${existing},`
    const body = `\n${indent}${content}\n${indent}${arm},\n${lineIndentAt(source, matchIndex)}`
    return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
  }
  const closeIndent = inner.slice(lastNewline + 1)
  let content = inner.slice(0, lastNewline).trimEnd()
  const entryIndent =
    content.match(/\n([ \t]+)\S/)?.[1] ?? `${closeIndent}    `
  if (content !== '' && !content.endsWith(',')) {
    content = `${content},`
  }
  const body =
    content === ''
      ? `\n${entryIndent}${arm},\n${closeIndent}`
      : `${content}\n${entryIndent}${arm},\n${closeIndent}`
  return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
}
