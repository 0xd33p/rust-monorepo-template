import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { ensureEnvFile, parseEnvValue, readEnvFile } from './env'

test('ensureEnvFile creates the env file from the example', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-env-'))
  try {
    const example = join(dir, '.env.example')
    const env = join(dir, '.env')
    await writeFile(example, 'BIND_ADDR=127.0.0.1:3000\n')
    expect(await ensureEnvFile(example, env)).toBe('created')
    expect(await readFile(env, 'utf8')).toBe('BIND_ADDR=127.0.0.1:3000\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ensureEnvFile never overwrites an existing env file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-env-'))
  try {
    const example = join(dir, '.env.example')
    const env = join(dir, '.env')
    await writeFile(example, 'BIND_ADDR=127.0.0.1:3000\n')
    await writeFile(env, 'BIND_ADDR=127.0.0.1:3999\nCUSTOM=1\n')
    expect(await ensureEnvFile(example, env)).toBe('existing')
    expect(await ensureEnvFile(example, env)).toBe('existing')
    expect(await readFile(env, 'utf8')).toBe(
      'BIND_ADDR=127.0.0.1:3999\nCUSTOM=1\n',
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ensureEnvFile fails when the example is missing and creates nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-env-'))
  try {
    const example = join(dir, '.env.example')
    const env = join(dir, '.env')
    await expect(ensureEnvFile(example, env)).rejects.toThrow(
      'Env example file not found',
    )
    expect(existsSync(env)).toBe(false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('readEnvFile reads an existing file and returns null when missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-env-'))
  try {
    const env = join(dir, '.env')
    expect(await readEnvFile(env)).toBeNull()
    await writeFile(env, 'DATABASE_URL=postgres://example\n')
    expect(await readEnvFile(env)).toBe('DATABASE_URL=postgres://example\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('parseEnvValue reads uncommented keys and strips surrounding quotes', () => {
  const content = [
    '# BIND_ADDR=127.0.0.1:9999',
    'BIND_ADDR="127.0.0.1:3100"',
    'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter',
    'EMPTY=',
  ].join('\n')
  expect(parseEnvValue(content, 'BIND_ADDR')).toBe('127.0.0.1:3100')
  expect(parseEnvValue(content, 'DATABASE_URL')).toBe(
    'postgres://starter:starter@127.0.0.1:5432/starter',
  )
  expect(parseEnvValue(content, 'EMPTY')).toBe('')
  expect(parseEnvValue(content, 'MISSING')).toBeNull()
})
