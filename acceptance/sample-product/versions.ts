export interface ReleaseTag {
  name: string
  commit: string
}

export function parseReleaseTag(
  name: string,
): [number, number, number] | null {
  const match = name.match(/^v(\d+)\.(\d+)\.(\d+)$/)
  if (!match) {
    return null
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compareVersions(
  left: [number, number, number],
  right: [number, number, number],
): number {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index]
    }
  }
  return 0
}

export function selectPreviousReleaseTag(
  tags: ReleaseTag[],
  headCommit: string,
  hasCandidateChanges: boolean,
): ReleaseTag | undefined {
  const candidates = tags
    .map((tag) => ({ tag, version: parseReleaseTag(tag.name) }))
    .filter(
      (
        entry,
      ): entry is { tag: ReleaseTag; version: [number, number, number] } =>
        entry.version !== null,
    )
    .sort((left, right) => compareVersions(right.version, left.version))
  for (const { tag } of candidates) {
    if (tag.commit !== headCommit || hasCandidateChanges) {
      return tag
    }
  }
  return undefined
}
