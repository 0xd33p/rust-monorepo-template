export function extractVersion(text: string): string | null {
  const match = text.match(/(\d+)\.(\d+)\.(\d+)/)
  return match ? match[0] : null
}

function parseParts(version: string): [number, number, number] | null {
  const match = version.match(/^(\d+)\.(\d+)(?:\.(\d+))?/)
  if (!match) {
    return null
  }
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)]
}

export function compareVersions(left: string, right: string): number {
  const a = parseParts(left)
  const b = parseParts(right)
  if (!a || !b) {
    return a ? 1 : b ? -1 : 0
  }
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) {
      return a[index] - b[index]
    }
  }
  return 0
}

export function satisfiesMinimum(actual: string, minimum: string): boolean {
  return compareVersions(actual, minimum) >= 0
}
