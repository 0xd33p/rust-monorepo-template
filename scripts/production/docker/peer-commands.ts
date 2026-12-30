import type { CommandSpec } from '../../command-specs'
import { dockerSpec, type LabelValue } from './commands'

export interface NetworkInspectInput {
  root: string
  env: NodeJS.ProcessEnv
}

export function networkListSpec(input: NetworkInspectInput): CommandSpec {
  return dockerSpec({
    name: 'list docker networks',
    root: input.root,
    env: input.env,
    args: ['network', 'ls', '-q'],
  })
}

export function networkInspectSpec(
  networkIds: string[],
  input: NetworkInspectInput,
): CommandSpec {
  return dockerSpec({
    name: 'inspect docker networks',
    root: input.root,
    env: input.env,
    args: [
      'network',
      'inspect',
      '--format',
      '{{range .IPAM.Config}}{{.Subnet}} {{end}}',
      ...networkIds,
    ],
  })
}

export interface CreateNetworkInput {
  name: string
  subnet: string
  label: LabelValue
  root: string
  env: NodeJS.ProcessEnv
}

export function createNetworkSpec(input: CreateNetworkInput): CommandSpec {
  return dockerSpec({
    name: `create network ${input.name}`,
    root: input.root,
    env: input.env,
    args: [
      'network',
      'create',
      '--driver',
      'bridge',
      '--subnet',
      input.subnet,
      '--label',
      `${input.label.key}=${input.label.value}`,
      input.name,
    ],
  })
}

export interface ConnectNetworkInput {
  network: string
  containerId: string
  root: string
  env: NodeJS.ProcessEnv
}

export function connectNetworkSpec(input: ConnectNetworkInput): CommandSpec {
  return dockerSpec({
    name: `connect ${input.containerId} to ${input.network}`,
    root: input.root,
    env: input.env,
    args: ['network', 'connect', input.network, input.containerId],
  })
}

export interface RunHelperContainerInput {
  name: string
  image: string
  network: string
  label: LabelValue
  root: string
  env: NodeJS.ProcessEnv
}

export function runHelperContainerSpec(
  input: RunHelperContainerInput,
): CommandSpec {
  return dockerSpec({
    name: `start helper ${input.name}`,
    root: input.root,
    env: input.env,
    args: [
      'run',
      '-d',
      '--name',
      input.name,
      '--network',
      input.network,
      '--label',
      `${input.label.key}=${input.label.value}`,
      '--entrypoint',
      'sleep',
      input.image,
      '300',
    ],
  })
}

export interface RemoveContainersInput {
  names: string[]
  root: string
  env: NodeJS.ProcessEnv
}

export function removeContainersSpec(input: RemoveContainersInput): CommandSpec {
  return dockerSpec({
    name: 'remove helper containers',
    root: input.root,
    env: input.env,
    args: ['rm', '-f', ...input.names],
  })
}

export interface RemoveNetworkInput {
  name: string
  root: string
  env: NodeJS.ProcessEnv
}

export function removeNetworkSpec(input: RemoveNetworkInput): CommandSpec {
  return dockerSpec({
    name: `remove network ${input.name}`,
    root: input.root,
    env: input.env,
    args: ['network', 'rm', input.name],
  })
}

export interface SmokeLabelInput {
  label: LabelValue
  root: string
  env: NodeJS.ProcessEnv
}

export function smokeLabelListSpecs(input: SmokeLabelInput): CommandSpec[] {
  const filter = `label=${input.label.key}=${input.label.value}`
  return [
    dockerSpec({
      name: 'inspect smoke containers',
      root: input.root,
      env: input.env,
      args: ['ps', '-aq', '--filter', filter],
    }),
    dockerSpec({
      name: 'inspect smoke networks',
      root: input.root,
      env: input.env,
      args: ['network', 'ls', '-q', '--filter', filter],
    }),
  ]
}
