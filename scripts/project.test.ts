import { expect, test } from 'bun:test'
import {
  parseBunPin,
  parseRustToolchain,
  parseRustVersion,
} from './project'

test('parseBunPin reads the pinned Bun version from packageManager', () => {
  expect(parseBunPin('bun@1.4.5')).toBe('1.4.5')
  expect(parseBunPin('bun@1.4.5+abcdef')).toBe('1.4.5')
  expect(parseBunPin('npm@10.0.0')).toBeNull()
  expect(parseBunPin(undefined)).toBeNull()
})

test('parseRustVersion reads rust-version from Cargo.toml', () => {
  const manifest = '[package]\nname = "app"\nrust-version = "1.94"\n'
  expect(parseRustVersion(manifest)).toBe('1.94')
  expect(parseRustVersion('[package]\nname = "app"\n')).toBeNull()
})

test('parseRustToolchain reads channel and components', () => {
  const toolchain =
    '[toolchain]\nchannel = "stable"\ncomponents = ["clippy", "rustfmt"]\n'
  expect(parseRustToolchain(toolchain)).toEqual({
    channel: 'stable',
    components: ['clippy', 'rustfmt'],
  })
})
