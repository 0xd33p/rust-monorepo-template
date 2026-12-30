import type { CommandSpec } from '../command-specs'
import { repoPaths } from '../repo'

export type CheckMode = 'fast' | 'full'

export type CheckStep =
  | { kind: 'command'; name: string; spec: CommandSpec }
  | { kind: 'sqlx-check'; name: string }

export function parseCheckMode(value: string | undefined): CheckMode {
  if (value === 'fast' || value === 'full') {
    return value
  }
  throw new Error(
    `Unknown check mode "${value ?? ''}". Run bun run check:fast or bun run check.`,
  )
}

function backendStep(
  name: string,
  args: string[],
  root: string,
  env: NodeJS.ProcessEnv,
): CheckStep {
  return {
    kind: 'command',
    name,
    spec: {
      name,
      command: 'cargo',
      args,
      cwd: repoPaths(root).backendDir,
      env,
    },
  }
}

function frontendStep(
  name: string,
  script: string,
  root: string,
  env: NodeJS.ProcessEnv,
): CheckStep {
  return {
    kind: 'command',
    name,
    spec: {
      name,
      command: 'bun',
      args: ['run', script],
      cwd: repoPaths(root).frontendDir,
      env,
    },
  }
}

function rootTestStep(root: string, env: NodeJS.ProcessEnv): CheckStep {
  return {
    kind: 'command',
    name: 'root tests',
    spec: {
      name: 'root tests',
      command: 'bun',
      args: ['run', 'test'],
      cwd: repoPaths(root).root,
      env,
    },
  }
}

export function checkSteps(
  mode: CheckMode,
  root: string,
  processEnv: NodeJS.ProcessEnv,
): CheckStep[] {
  const format = backendStep(
    'backend format',
    ['fmt', '--all', '--', '--check'],
    root,
    processEnv,
  )
  if (mode === 'fast') {
    return [
      format,
      backendStep(
        'backend product tests',
        ['test', '--all-features', '--test', 'product'],
        root,
        processEnv,
      ),
      frontendStep('frontend lint', 'lint', root, processEnv),
      frontendStep('frontend typecheck', 'typecheck', root, processEnv),
      frontendStep('frontend unit tests', 'test', root, processEnv),
    ]
  }
  return [
    format,
    backendStep(
      'backend clippy',
      ['clippy', '--all-targets', '--all-features', '--', '-D', 'warnings'],
      root,
      processEnv,
    ),
    backendStep(
      'backend tests',
      ['test', '--all-features'],
      root,
      processEnv,
    ),
    { kind: 'sqlx-check', name: 'sqlx prepare check' },
    frontendStep('frontend lint', 'lint', root, processEnv),
    frontendStep('frontend typecheck', 'typecheck', root, processEnv),
    frontendStep('frontend unit tests', 'test', root, processEnv),
    frontendStep('frontend build', 'build', root, processEnv),
    rootTestStep(root, processEnv),
  ]
}
