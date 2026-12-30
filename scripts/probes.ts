import { spawnSync } from 'node:child_process'
import { readProjectPins } from './project'
import { repoRoot } from './repo'
import type { Probe, RequiredToolInput } from './tools'
import { extractVersion } from './versions'

function runProbe(command: string, args: string[], cwd: string): Probe {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15_000,
  })
  if (result.error) {
    return { available: false, error: result.error.message }
  }
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  if (result.status !== 0) {
    const error = (stderr.trim() || stdout.trim() || `${command} exited with code ${result.status}`)
      .split('\n')
      .slice(0, 3)
      .join('\n')
    return { available: false, error }
  }
  const version = extractVersion(`${stdout}\n${stderr}`)
  return version ? { available: true, version } : { available: true }
}

function componentArgs(component: string): string[] {
  if (component === 'rustfmt') {
    return ['fmt', '--version']
  }
  return [component, '--version']
}

export function collectRequiredProbes(
  root: string = repoRoot,
): RequiredToolInput {
  const pins = readProjectPins(root)
  const rustComponents: Record<string, Probe> = {}
  for (const component of pins.rustComponents) {
    rustComponents[component] = runProbe(
      'cargo',
      componentArgs(component),
      root,
    )
  }
  return {
    bun: runProbe('bun', ['--version'], root),
    rustc: runProbe('rustc', ['--version'], root),
    cargo: runProbe('cargo', ['--version'], root),
    rustComponents,
    docker: runProbe('docker', ['--version'], root),
    compose: runProbe('docker', ['compose', 'version'], root),
    daemon: runProbe('docker', ['info', '--format', '{{.ServerVersion}}'], root),
    expectedBun: pins.bun,
    minimumRust: pins.rustVersion,
  }
}

export function probeSqlx(root: string = repoRoot): Probe {
  return runProbe('sqlx', ['--version'], root)
}

export function probeCargoWatch(root: string = repoRoot): Probe {
  return runProbe('cargo', ['watch', '--version'], root)
}
