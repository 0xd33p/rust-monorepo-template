import { expect, test } from 'bun:test'
import { normalizeRemoteUrl, sameRemoteUrl } from './remotes'

const canonical = 'https://github.com/0xd33p/rust-monorepo-template.git'

test('remote URL normalization matches http, https, ssh, scp, and .git forms', () => {
  const equivalent = [
    canonical,
    'https://github.com/0xd33p/rust-monorepo-template',
    'https://github.com/0xd33p/rust-monorepo-template/',
    'http://github.com/0xd33p/rust-monorepo-template.git',
    'git@github.com:0xd33p/rust-monorepo-template.git',
    'git@github.com:0xd33p/rust-monorepo-template',
    'ssh://git@github.com/0xd33p/rust-monorepo-template.git',
    'ssh://git@github.com/0xd33p/rust-monorepo-template',
    'HTTPS://GitHub.com/0xd33p/rust-monorepo-template.git',
  ]
  for (const url of equivalent) {
    expect(sameRemoteUrl(url, canonical)).toBe(true)
  }
  expect(normalizeRemoteUrl(canonical)).not.toBe(
    normalizeRemoteUrl('https://github.com/0xd33p/other-product.git'),
  )
  expect(sameRemoteUrl(canonical, 'https://github.com/0xd33p/other')).toBe(
    false,
  )
})

test('remote URL normalization matches local bare repository paths and file URLs', () => {
  const bare = '/tmp/adopt-template/template.git'
  expect(sameRemoteUrl(bare, '/tmp/adopt-template/template')).toBe(true)
  expect(sameRemoteUrl(bare, '/tmp/adopt-template/template/')).toBe(true)
  expect(sameRemoteUrl(bare, 'file:///tmp/adopt-template/template.git')).toBe(
    true,
  )
  expect(sameRemoteUrl(bare, '/tmp/adopt-template/other.git')).toBe(false)
})
