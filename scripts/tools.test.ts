import { expect, test } from 'bun:test'
import { evaluateOptionalTools } from './optional-tools'
import { evaluateRequiredTools, type RequiredToolInput } from './tools'

function healthyInput(): RequiredToolInput {
  return {
    bun: { available: true, version: '1.4.5' },
    rustc: { available: true, version: '1.94.0' },
    cargo: { available: true, version: '1.94.0' },
    rustComponents: {
      clippy: { available: true, version: '0.1.94' },
      rustfmt: { available: true, version: '1.8.0' },
    },
    docker: { available: true, version: '29.10.0' },
    compose: { available: true, version: '5.8.0' },
    daemon: { available: true, version: '29.10.0' },
    expectedBun: '1.4.5',
    minimumRust: '1.94',
  }
}

function failedChecks(input: RequiredToolInput) {
  return evaluateRequiredTools(input).checks.filter((check) => !check.ok)
}

test('required tools pass with the pinned versions and report every required check', () => {
  const evaluation = evaluateRequiredTools(healthyInput())
  expect(evaluation.ok).toBe(true)
  expect(evaluation.checks.map((check) => check.name)).toEqual([
    'Bun',
    'Rust',
    'Cargo',
    'Rust component clippy',
    'Rust component rustfmt',
    'Docker',
    'Docker Compose',
    'Docker daemon',
  ])
  for (const check of evaluation.checks) {
    expect(check.remedy).toBeUndefined()
  }
})

test('a Bun version that differs from the packageManager pin fails with an install command', () => {
  const input = healthyInput()
  input.bun = { available: true, version: '1.3.0' }
  const evaluation = evaluateRequiredTools(input)
  expect(evaluation.ok).toBe(false)
  const [check] = failedChecks(input)
  expect(check.name).toBe('Bun')
  expect(check.detail).toContain('1.3.0')
  expect(check.detail).toContain('1.4.5')
  expect(check.remedy).toContain('bun-v1.4.5')
})

test('missing Bun fails with an install command', () => {
  const input = healthyInput()
  input.bun = { available: false, error: 'spawnSync bun ENOENT' }
  const [check] = failedChecks(input)
  expect(check.name).toBe('Bun')
  expect(check.remedy).toContain('https://bun.sh/install')
})

test('a Rust compiler older than Cargo.toml rust-version fails with the update command', () => {
  const input = healthyInput()
  input.rustc = { available: true, version: '1.93.1' }
  const evaluation = evaluateRequiredTools(input)
  expect(evaluation.ok).toBe(false)
  const [check] = failedChecks(input)
  expect(check.name).toBe('Rust')
  expect(check.detail).toContain('1.93.1')
  expect(check.detail).toContain('1.94')
  expect(check.remedy).toContain('rustup update stable')
})

test('a missing Rust toolchain component fails with the component install command', () => {
  const input = healthyInput()
  input.rustComponents.clippy = {
    available: false,
    error: 'error: no such command: clippy',
  }
  const evaluation = evaluateRequiredTools(input)
  expect(evaluation.ok).toBe(false)
  const [check] = failedChecks(input)
  expect(check.name).toBe('Rust component clippy')
  expect(check.remedy).toBe(
    'Install the clippy component with rustup: rustup component add clippy',
  )
})

test('missing Docker Compose plugin fails independently of the Docker CLI', () => {
  const input = healthyInput()
  input.compose = { available: false, error: 'docker: unknown command: compose' }
  const evaluation = evaluateRequiredTools(input)
  expect(evaluation.ok).toBe(false)
  const failed = failedChecks(input)
  expect(failed.map((check) => check.name)).toEqual(['Docker Compose'])
  expect(failed[0].remedy).toContain('docs.docker.com/compose')
})

test('Docker permission errors surface the group membership remedy', () => {
  const input = healthyInput()
  input.daemon = {
    available: false,
    error:
      'permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock',
  }
  const evaluation = evaluateRequiredTools(input)
  expect(evaluation.ok).toBe(false)
  const [check] = failedChecks(input)
  expect(check.name).toBe('Docker daemon')
  expect(check.detail).toContain('permission denied')
  expect(check.remedy).toContain('sudo usermod -aG docker $USER')
  expect(check.remedy).toContain('sign out and back in')
})

test('an unreachable Docker daemon suggests starting the daemon instead of group changes', () => {
  const input = healthyInput()
  input.daemon = {
    available: false,
    error:
      'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?',
  }
  const [check] = failedChecks(input)
  expect(check.name).toBe('Docker daemon')
  expect(check.remedy).toContain('sudo systemctl start docker')
  expect(check.remedy).not.toContain('usermod')
})

test('optional tools report install commands without failing the evaluation', () => {
  const checks = evaluateOptionalTools({
    sqlx: { available: false, error: 'not found' },
    cargoWatch: { available: false, error: 'not found' },
    chromium: { available: false, error: 'not installed' },
  })
  expect(checks).toHaveLength(3)
  expect(checks.every((check) => !check.ok)).toBe(true)
  const byName = new Map(checks.map((check) => [check.name, check]))
  expect(byName.get('sqlx-cli')?.remedy).toContain('cargo install sqlx-cli')
  expect(byName.get('Playwright Chromium')?.remedy).toContain(
    'bunx playwright install chromium',
  )
  expect(byName.get('cargo-watch')?.remedy).toContain(
    'cargo install cargo-watch',
  )
})

test('installed optional tools are marked ok with their versions', () => {
  const checks = evaluateOptionalTools({
    sqlx: { available: true, version: '0.9.1' },
    cargoWatch: { available: true, version: '8.5.3' },
    chromium: { available: true },
  })
  expect(checks.map((check) => check.ok)).toEqual([true, true, true])
  const byName = new Map(checks.map((check) => [check.name, check]))
  expect(byName.get('sqlx-cli')?.detail).toContain('0.9.1')
  expect(byName.get('cargo-watch')?.detail).toContain('8.5.3')
  expect(byName.get('Playwright Chromium')?.remedy).toBeUndefined()
})
