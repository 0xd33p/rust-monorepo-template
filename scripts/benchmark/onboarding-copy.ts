import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { parseEnvValue } from '../env'
import { errorMessage } from '../errors'
import { isPortInUse } from '../ports'
import {
  assertProjectAbsent,
  assertValidProjectName,
} from './docker-project'
import { cleanupOnboardingWorkspace } from './onboarding-cleanup'
import {
  allocateOnboardingPorts,
  assertBenchmarkPortsFree,
  onboardingPortTargets,
} from './ports'
import type { OnboardingPorts, OnboardingWorkspace } from './types'

export interface PrepareWorkspaceOptions {
  tempParent?: string
  processEnv?: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  copyRepository?: (repoRoot: string, dest: string) => Promise<void> | void
  allocatePorts?: () => Promise<OnboardingPorts>
  projectName?: () => string
  checkPortFree?: (host: string, port: number) => Promise<boolean>
  removeDir?: (path: string) => Promise<void>
  registerCleanup?: (
    cleanup: () => Promise<void> | void,
  ) => () => void
  log?: (line: string) => void
}

function replaceEnvValue(
  content: string,
  key: string,
  value: string,
): string {
  let found = false
  const lines = content.split('\n').map((line) => {
    const trimmed = line.trim()
    if (trimmed.startsWith('#') || !trimmed.startsWith(`${key}=`)) {
      return line
    }
    found = true
    return `${key}=${value}`
  })
  if (!found) {
    throw new Error(`Expected ${key} in backend/.env.example.`)
  }
  return lines.join('\n')
}

export function rewriteEnvExample(
  content: string,
  ports: OnboardingPorts,
): string {
  const databaseUrl = parseEnvValue(content, 'DATABASE_URL')
  if (!databaseUrl) {
    throw new Error('Expected DATABASE_URL in backend/.env.example.')
  }
  const updatedDatabaseUrl = databaseUrl.replace(
    /^([^?]*@[^:/]+:)(\d+)(\/.*)$/,
    (_match, prefix: string, _port: string, suffix: string) =>
      `${prefix}${ports.postgres}${suffix}`,
  )
  if (
    updatedDatabaseUrl === databaseUrl &&
    !databaseUrl.includes(`:${ports.postgres}/`)
  ) {
    throw new Error(
      `DATABASE_URL in backend/.env.example has an unexpected shape: ${databaseUrl}`,
    )
  }
  let updated = replaceEnvValue(
    content,
    'BIND_ADDR',
    `127.0.0.1:${ports.backend}`,
  )
  updated = replaceEnvValue(updated, 'DATABASE_URL', updatedDatabaseUrl)
  updated = replaceEnvValue(
    updated,
    'APP_ORIGIN',
    `http://localhost:${ports.frontend}`,
  )
  updated = replaceEnvValue(updated, 'SMTP_PORT', String(ports.mailpitSmtp))
  return updated
}

export function rewriteComposePorts(
  content: string,
  ports: OnboardingPorts,
): string {
  const mappings: Array<{
    label: string
    pattern: RegExp
    replacement: string
  }> = [
    {
      label: '5432',
      pattern: /^(\s*-\s*)"127\.0\.0\.1:5432:5432"(\s*)$/m,
      replacement: `$1"127.0.0.1:${ports.postgres}:5432"$2`,
    },
    {
      label: '1025',
      pattern: /^(\s*-\s*)"127\.0\.0\.1:1025:1025"(\s*)$/m,
      replacement: `$1"127.0.0.1:${ports.mailpitSmtp}:1025"$2`,
    },
    {
      label: '8025',
      pattern: /^(\s*-\s*)"127\.0\.0\.1:8025:8025"(\s*)$/m,
      replacement: `$1"127.0.0.1:${ports.mailpitHttp}:8025"$2`,
    },
  ]
  let updated = content
  for (const mapping of mappings) {
    const next = updated.replace(mapping.pattern, mapping.replacement)
    if (next === updated) {
      throw new Error(
        `compose.yaml is missing the expected port mapping for ${mapping.label}.`,
      )
    }
    updated = next
  }
  return updated
}

export function copyRepositoryHead(repoRoot: string, dest: string): void {
  const archive = execFileSync('git', ['archive', '--format=tar', 'HEAD'], {
    cwd: repoRoot,
    maxBuffer: 64 * 1024 * 1024,
  })
  const result = spawnSync('tar', ['-x', '-C', dest], {
    input: archive,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(
      `Could not extract HEAD archive: ${result.stderr?.toString() ?? ''}`,
    )
  }
}

function defaultProjectName(): string {
  return `benchmark-${process.pid}-${Date.now().toString(36)}`
}

export async function prepareOnboardingWorkspace(
  repoRoot: string,
  options: PrepareWorkspaceOptions,
): Promise<OnboardingWorkspace> {
  const projectName = (options.projectName ?? defaultProjectName)().toLowerCase()
  assertValidProjectName(projectName)
  const processEnv = options.processEnv ?? process.env
  const checkPortFree = options.checkPortFree ?? isPortInUse
  const allocatePorts = options.allocatePorts ?? allocateOnboardingPorts
  const ports = await allocatePorts()
  await assertBenchmarkPortsFree(onboardingPortTargets(ports), checkPortFree)
  await assertProjectAbsent(projectName, repoRoot, processEnv, options.runCommand)

  const tempParent = options.tempParent ?? tmpdir()
  const root = await mkdtemp(join(tempParent, 'benchmark-onboarding-'))
  const env = { ...processEnv, COMPOSE_PROJECT_NAME: projectName }
  const removeDir =
    options.removeDir ??
    ((path: string) => rm(path, { recursive: true, force: true }))
  let cleaned = false
  let unregister: () => void = () => undefined
  const cleanup = async () => {
    if (cleaned) {
      return
    }
    cleaned = true
    unregister()
    await cleanupOnboardingWorkspace({
      root,
      projectName,
      env,
      runCommand: options.runCommand,
      removeDir,
      log: options.log,
    })
  }
  unregister = options.registerCleanup?.(cleanup) ?? (() => undefined)

  try {
    const copyRepository = options.copyRepository ?? copyRepositoryHead
    await copyRepository(repoRoot, root)
    const envExamplePath = join(root, 'backend', '.env.example')
    const composePath = join(root, 'compose.yaml')
    await writeFile(
      envExamplePath,
      rewriteEnvExample(await readFile(envExamplePath, 'utf8'), ports),
    )
    await writeFile(
      composePath,
      rewriteComposePorts(await readFile(composePath, 'utf8'), ports),
    )
  } catch (error) {
    try {
      await cleanup()
    } catch (cleanupError) {
      options.log?.(
        `[benchmark] cleanup after prepare failure: ${errorMessage(cleanupError)}`,
      )
    }
    throw error
  }

  return {
    root,
    projectName,
    ports,
    env,
    healthUrl: `http://127.0.0.1:${ports.backend}/api/health`,
    frontendUrl: `http://127.0.0.1:${ports.frontend}`,
    cleanup,
  }
}
