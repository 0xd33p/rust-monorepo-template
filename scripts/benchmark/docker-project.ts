import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { outputTail } from '../command-runner'

export type ProjectResourceKind = 'containers' | 'volumes' | 'networks'

export interface ProjectResource {
  kind: ProjectResourceKind
  ids: string[]
}

const projectNamePattern = /^[a-z0-9][a-z0-9_-]*$/

export function assertValidProjectName(name: string): void {
  if (!projectNamePattern.test(name)) {
    throw new Error(
      `Invalid Docker Compose project name "${name}". Use lowercase letters, digits, hyphens, or underscores.`,
    )
  }
}

const resourceQueries: Array<{
  kind: ProjectResourceKind
  command: string
  args: (project: string) => string[]
}> = [
  {
    kind: 'containers',
    command: 'docker',
    args: (project) => [
      'ps',
      '-aq',
      '--filter',
      `label=com.docker.compose.project=${project}`,
    ],
  },
  {
    kind: 'volumes',
    command: 'docker',
    args: (project) => [
      'volume',
      'ls',
      '-q',
      '--filter',
      `label=com.docker.compose.project=${project}`,
    ],
  },
  {
    kind: 'networks',
    command: 'docker',
    args: (project) => [
      'network',
      'ls',
      '-q',
      '--filter',
      `label=com.docker.compose.project=${project}`,
    ],
  },
]

export interface ProjectResourceSpec {
  kind: ProjectResourceKind
  spec: CommandSpec
}

export function projectResourceSpecs(
  projectName: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
): ProjectResourceSpec[] {
  return resourceQueries.map((query) => ({
    kind: query.kind,
    spec: {
      name: `inspect ${query.kind}`,
      command: query.command,
      args: query.args(projectName),
      cwd,
      env,
    },
  }))
}

export async function inspectProjectResources(
  projectName: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
): Promise<ProjectResource[]> {
  const found: ProjectResource[] = []
  for (const entry of projectResourceSpecs(projectName, cwd, env)) {
    const result = await runCommand(entry.spec)
    if (result.status !== 0) {
      throw new Error(
        `Could not inspect Docker resources for project ${projectName}: ${outputTail(result)}`,
      )
    }
    const ids = result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (ids.length > 0) {
      found.push({ kind: entry.kind, ids })
    }
  }
  return found
}

export function formatProjectResources(
  projectName: string,
  resources: ProjectResource[],
): string {
  return resources
    .map(
      (resource) =>
        `${resource.kind} for ${projectName}: ${resource.ids.join(', ')}`,
    )
    .join('; ')
}

export async function assertProjectAbsent(
  projectName: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
): Promise<void> {
  const resources = await inspectProjectResources(
    projectName,
    cwd,
    env,
    runCommand,
  )
  if (resources.length > 0) {
    throw new Error(
      `Docker resources already exist for benchmark project ${projectName}: ${formatProjectResources(projectName, resources)}. Remove them before rerunning bun run benchmark.`,
    )
  }
}
