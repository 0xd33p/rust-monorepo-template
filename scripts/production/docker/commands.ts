import type { CommandSpec } from '../../command-specs'
import type { StackService } from '../types'

export interface DockerCommandInput {
  name: string
  root: string
  env: NodeJS.ProcessEnv
  args: string[]
}

export interface LabelValue {
  key: string
  value: string
}

export function dockerSpec(input: DockerCommandInput): CommandSpec {
  return {
    name: input.name,
    command: 'docker',
    args: input.args,
    cwd: input.root,
    env: input.env,
  }
}

export interface ContainerLookupInput {
  service: StackService
  projectName: string
  root: string
  env: NodeJS.ProcessEnv
}

export function containerIdSpec(input: ContainerLookupInput): CommandSpec {
  return dockerSpec({
    name: `find ${input.service} container`,
    root: input.root,
    env: input.env,
    args: [
      'ps',
      '-aq',
      '--filter',
      `label=com.docker.compose.project=${input.projectName}`,
      '--filter',
      `label=com.docker.compose.service=${input.service}`,
    ],
  })
}

export interface ContainerInput {
  containerId: string
  root: string
  env: NodeJS.ProcessEnv
}

export function inspectStateSpec(input: ContainerInput): CommandSpec {
  return dockerSpec({
    name: 'inspect container state',
    root: input.root,
    env: input.env,
    args: ['inspect', '--format', '{{json .State}}', input.containerId],
  })
}

export function inspectPortsSpec(input: ContainerInput): CommandSpec {
  return dockerSpec({
    name: 'inspect container ports',
    root: input.root,
    env: input.env,
    args: [
      'inspect',
      '--format',
      '{{json .HostConfig.PortBindings}}',
      input.containerId,
    ],
  })
}

export function inspectNetworksSpec(input: ContainerInput): CommandSpec {
  return dockerSpec({
    name: 'inspect container networks',
    root: input.root,
    env: input.env,
    args: [
      'inspect',
      '--format',
      '{{json .NetworkSettings.Networks}}',
      input.containerId,
    ],
  })
}

export interface ExecInput extends ContainerInput {
  args: string[]
}

export function execSpec(input: ExecInput): CommandSpec {
  return dockerSpec({
    name: `container exec ${input.args[0] ?? ''}`.trim(),
    root: input.root,
    env: input.env,
    args: ['exec', input.containerId, ...input.args],
  })
}

export interface LogsInput extends ContainerInput {
  tail: number
}

export function logsSpec(input: LogsInput): CommandSpec {
  return dockerSpec({
    name: 'container logs',
    root: input.root,
    env: input.env,
    args: ['logs', '--tail', String(input.tail), input.containerId],
  })
}
