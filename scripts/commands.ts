import { repoPaths, repoRoot } from './repo'

export interface CommandSpec {
  name: string
  command: string
  args: string[]
  cwd: string
}

export const backendHost = '127.0.0.1'
export const backendPort = 3000
export const frontendHost = '127.0.0.1'
export const frontendPort = 5173
export const backendHealthUrl = `http://${backendHost}:${backendPort}/api/health`
export const frontendUrl = `http://${frontendHost}:${frontendPort}`

export function commandLine(spec: Pick<CommandSpec, 'command' | 'args'>): string {
  return [spec.command, ...spec.args].join(' ')
}

export function composeUpCommand(root = repoRoot): CommandSpec {
  return {
    name: 'compose',
    command: 'docker',
    args: ['compose', 'up', '-d', '--wait', 'postgres', 'mailpit'],
    cwd: root,
  }
}

export function installCommands(root = repoRoot): CommandSpec[] {
  const paths = repoPaths(root)
  return [
    {
      name: 'root dependencies',
      command: 'bun',
      args: ['install', '--frozen-lockfile'],
      cwd: paths.root,
    },
    {
      name: 'frontend dependencies',
      command: 'bun',
      args: ['install', '--frozen-lockfile'],
      cwd: paths.frontendDir,
    },
  ]
}

export function backendCommand(
  root = repoRoot,
  hasCargoWatch = false,
): CommandSpec {
  const paths = repoPaths(root)
  return {
    name: 'backend',
    command: 'cargo',
    args: hasCargoWatch ? ['watch', '-x', 'run'] : ['run'],
    cwd: paths.backendDir,
  }
}

export function frontendCommand(root = repoRoot): CommandSpec {
  const paths = repoPaths(root)
  return {
    name: 'frontend',
    command: 'bun',
    args: [
      'run',
      'dev',
      '--',
      '--host',
      frontendHost,
      '--port',
      String(frontendPort),
      '--strictPort',
    ],
    cwd: paths.frontendDir,
  }
}
