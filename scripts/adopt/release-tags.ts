export type ReleaseVersion = [number, number, number]

export function parseRemoteTagNames(output: string): string[] {
  const names = new Set<string>()
  for (const line of output.split(/\r?\n/)) {
    const separator = line.indexOf('\t')
    if (separator === -1) {
      continue
    }
    const ref = line.slice(separator + 1).trim()
    if (!ref.startsWith('refs/tags/')) {
      continue
    }
    let name = ref.slice('refs/tags/'.length)
    if (name.endsWith('^{}')) {
      name = name.slice(0, -3)
    }
    if (name !== '') {
      names.add(name)
    }
  }
  return [...names]
}

export function parseReleaseTag(name: string): ReleaseVersion | null {
  const match = name.match(/^v(\d+)\.(\d+)\.(\d+)$/)
  if (!match) {
    return null
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compareVersions(left: ReleaseVersion, right: ReleaseVersion): number {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index]
    }
  }
  return 0
}

export function selectLatestReleaseTag(tagNames: string[]): string | undefined {
  const candidates = tagNames
    .map((name) => ({ name, version: parseReleaseTag(name) }))
    .filter(
      (
        entry,
      ): entry is { name: string; version: ReleaseVersion } =>
        entry.version !== null,
    )
  candidates.sort((left, right) =>
    compareVersions(right.version, left.version),
  )
  return candidates[0]?.name
}
