import { expect, test } from 'bun:test'
import {
  parseRemoteTagNames,
  parseRemoteTags,
  parseReleaseTag,
  selectLatestRelease,
  selectLatestReleaseTag,
} from './release-tags'

test('remote tag parsing deduplicates annotated tag peel entries', () => {
  const output = [
    '1111111111111111111111111111111111111111\trefs/tags/v0.10.0',
    '2222222222222222222222222222222222222222\trefs/tags/v0.10.0^{}',
    '3333333333333333333333333333333333333333\trefs/tags/v0.2.0',
    '4444444444444444444444444444444444444444\trefs/tags/v0.2.0^{}',
    '5555555555555555555555555555555555555555\trefs/tags/nightly',
    '6666666666666666666666666666666666666666\trefs/heads/main',
    'malformed-line',
    '',
  ].join('\n')
  expect(parseRemoteTagNames(output).sort()).toEqual([
    'nightly',
    'v0.10.0',
    'v0.2.0',
  ])
  expect(parseRemoteTags(output)).toEqual([
    { name: 'v0.10.0', commit: '2222222222222222222222222222222222222222' },
    { name: 'v0.2.0', commit: '4444444444444444444444444444444444444444' },
    { name: 'nightly', commit: '5555555555555555555555555555555555555555' },
  ])
  expect(
    selectLatestRelease(parseRemoteTags(output)),
  ).toEqual({
    name: 'v0.10.0',
    commit: '2222222222222222222222222222222222222222',
  })
})

test('latest release tag uses semantic version order and ignores non-release tags', () => {
  expect(
    selectLatestReleaseTag([
      'v0.1.0',
      'v0.2.0',
      'v0.10.0',
      'v0.11.0-rc.1',
      'v1.2',
      'nightly',
      'release-2026',
      'v2.0.0',
    ]),
  ).toBe('v2.0.0')
  expect(
    selectLatestReleaseTag(['v0.1.0', 'v0.2.0', 'v0.10.0', 'nightly']),
  ).toBe('v0.10.0')
})

test('release tags require three numeric parts and no suffix', () => {
  expect(parseReleaseTag('v1.2.3')).toEqual([1, 2, 3])
  expect(parseReleaseTag('1.2.3')).toBeNull()
  expect(parseReleaseTag('v1.2')).toBeNull()
  expect(parseReleaseTag('v1.2.3-rc.1')).toBeNull()
  expect(parseReleaseTag('v1.2.3+meta')).toBeNull()
  expect(
    selectLatestReleaseTag(['nightly', 'v1.2', 'v1.2.3-rc.1', 'release-2026']),
  ).toBeUndefined()
})
