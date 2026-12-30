export type ReleaseVersion = [number, number, number]

export interface RemoteTag {
  name: string
  commit: string
}

export function parseRemoteTags(output: string): RemoteTag[] {
  const tags = new Map<string, { commit: string; peeled: boolean }>()
  for (const line of output.split(/\r?\n/)) {
    const separator = line.indexOf('\t')
    if (separator === -1) {
      continue
    }
    const commit = line.slice(0, separator).trim()
    const ref = line.slice(separator + 1).trim()
    if (!ref.startsWith('refs/tags/')) {
      continue
    }
    let name = ref.slice('refs/tags/'.length)
    const isPeel = name.endsWith('^{}')
    if (isPeel) {
      name = name.slice(0, -3)
    }
    if (name === '') {
      continue
    }
    const existing = tags.get(name)
    if (isPeel || !existing || !existing.peeled) {
      tags.set(name, { commit, peeled: isPeel || existing?.peeled === true })
    }
  }
  return [...tags].map(([name, tag]) => ({ name, commit: tag.commit }))
}

export function parseRemoteTagNames(output: string): string[] {
  return parseRemoteTags(output).map((tag) => tag.name)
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

export function selectLatestRelease(
  tags: RemoteTag[],
): RemoteTag | undefined {
  const candidates = tags
    .map((tag) => ({ tag, version: parseReleaseTag(tag.name) }))
    .filter(
      (
        entry,
      ): entry is { tag: RemoteTag; version: ReleaseVersion } =>
        entry.version !== null,
    )
  candidates.sort((left, right) =>
    compareVersions(right.version, left.version),
  )
  return candidates[0]?.tag
}

export function selectLatestReleaseTag(tagNames: string[]): string | undefined {
  return selectLatestRelease(
    tagNames.map((name) => ({ name, commit: '' })),
  )?.name
}
