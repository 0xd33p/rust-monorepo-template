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

function commandStep(
  name: string,
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): CheckStep {
  return {
    kind: 'command',
    name,
    spec: { name, command, args, cwd, env },
  }
}

export function checkSteps(
  mode: CheckMode,
  root: string,
  processEnv: NodeJS.ProcessEnv,
): CheckStep[] {
  const paths = repoPaths(root)
  const backend = (name: string, args: string[]) =>
    commandStep(name, 'cargo', args, paths.backendDir, processEnv)
  const frontend = (name: string, script: string) =>
    commandStep(name, 'bun', ['run', script], paths.frontendDir, processEnv)
  const frontendChecks = [
    frontend('frontend lint', 'lint'),
    frontend('frontend typecheck', 'typecheck'),
    frontend('frontend unit tests', 'test'),
  ]
  const format = backend('backend format', ['fmt', '--all', '--', '--check'])
  if (mode === 'fast') {
    return [
      format,
      backend('backend product tests', [
        'test',
        '--all-features',
        '--test',
        'product',
      ]),
      ...frontendChecks,
    ]
  }
  return [
    format,
    backend('backend clippy', [
      'clippy',
      '--all-targets',
      '--all-features',
      '--',
      '-D',
      'warnings',
    ]),
    backend('backend tests', ['test', '--all-features']),
    { kind: 'sqlx-check', name: 'sqlx prepare check' },
    ...frontendChecks,
    frontend('frontend build', 'build'),
    commandStep(
      'root tests',
      'bun',
      ['run', 'test'],
      paths.root,
      processEnv,
    ),
  ]
}
