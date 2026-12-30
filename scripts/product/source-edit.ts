function findMatchingDelimiter(
  source: string,
  openIndex: number,
  open: string,
  close: string,
): number {
  let depth = 0
  let index = openIndex
  while (index < source.length) {
    const character = source[index]
    if (character === "'" || character === '"' || character === '`') {
      index = skipString(source, index, character)
      continue
    }
    if (character === open) {
      depth += 1
    } else if (character === close) {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
    index += 1
  }
  throw new Error(`Source is missing a closing ${close} after index ${openIndex}`)
}

function skipString(source: string, start: number, quote: string): number {
  let index = start + 1
  while (index < source.length) {
    if (source[index] === '\\') {
      index += 2
      continue
    }
    if (source[index] === quote) {
      return index + 1
    }
    index += 1
  }
  throw new Error(`Source has an unterminated string starting at index ${start}`)
}

function lineIndentAt(source: string, index: number): string {
  const start = source.lastIndexOf('\n', index - 1) + 1
  return source.slice(start, index).match(/^[ \t]*/)?.[0] ?? ''
}

function insertionForContainer(
  source: string,
  marker: string,
  open: string,
  close: string,
  entry: string,
): string {
  const markerIndex = source.indexOf(marker)
  if (markerIndex === -1) {
    throw new Error(`Source is missing ${marker}`)
  }
  const openIndex = source.indexOf(open, markerIndex)
  if (openIndex === -1) {
    throw new Error(`Source is missing ${open} after ${marker}`)
  }
  const closeIndex = findMatchingDelimiter(source, openIndex, open, close)
  const inner = source.slice(openIndex + 1, closeIndex)
  const lastNewline = inner.lastIndexOf('\n')
  const propertyIndent = lineIndentAt(source, markerIndex)
  if (lastNewline === -1) {
    const existing = inner.trim().replace(/,\s*$/, '')
    const entryIndent = `${propertyIndent}  `
    const body = existing
      ? `\n${entryIndent}${existing},\n${entryIndent}${entry},\n${propertyIndent}`
      : `\n${entryIndent}${entry},\n${propertyIndent}`
    return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
  }
  const closeIndent = inner.slice(lastNewline + 1)
  let content = inner.slice(0, lastNewline).trimEnd()
  const entryIndent =
    content.match(/\n([ \t]+)\S/)?.[1] ?? `${closeIndent}  `
  if (content !== '' && !content.endsWith(',')) {
    content = `${content},`
  }
  const body =
    content === ''
      ? `\n${entryIndent}${entry},\n${closeIndent}`
      : `${content}\n${entryIndent}${entry},\n${closeIndent}`
  return `${source.slice(0, openIndex + 1)}${body}${source.slice(closeIndex)}`
}

export function insertObjectEntry(
  source: string,
  marker: string,
  entry: string,
): string {
  return insertionForContainer(source, marker, '{', '}', entry)
}

export function insertArrayEntry(
  source: string,
  marker: string,
  entry: string,
): string {
  return insertionForContainer(source, marker, '[', ']', entry)
}

export function insertImportLine(source: string, importLine: string): string {
  const lines = source.split('\n')
  let lastImport = -1
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trimStart().startsWith('import ')) {
      lastImport = index
    }
  }
  if (lastImport === -1) {
    throw new Error('Source has no import statement')
  }
  lines.splice(lastImport + 1, 0, importLine)
  return lines.join('\n')
}
