import { requireSuccess, type CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import { errorMessage } from '../../errors'
import { sleep } from '../../process'
import { parseCurlResponse } from '../checks/http'
import { composeUpSpec } from '../setup/compose'
import { parseSubnetList } from '../setup/subnet'
import type {
  HttpResponse,
  ProductionMode,
  RunningStack,
  StackService,
} from '../types'
import {
  containerIdSpec,
  execSpec,
  inspectNetworksSpec,
  inspectPortsSpec,
  inspectStateSpec,
  logsSpec,
} from './commands'
import { networkInspectSpec, networkListSpec } from './peer-commands'
import {
  parseContainerNetworks,
  parseContainerState,
  parsePublishedPorts,
  parseSingleContainerId,
  type ContainerNetwork,
  type ContainerState,
  type PublishedPort,
} from './parsers'
import { waitForProductionStack } from './wait'

export interface CommandContext {
  root: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
}

export async function listDockerSubnets(
  context: CommandContext,
): Promise<string[]> {
  const listSpec = networkListSpec(context)
  const listResult = requireSuccess(
    listSpec,
    await context.runCommand(listSpec),
  )
  const ids = listResult.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (ids.length === 0) {
    return []
  }
  const inspectSpec = networkInspectSpec(ids, context)
  const inspectResult = requireSuccess(
    inspectSpec,
    await context.runCommand(inspectSpec),
  )
  return parseSubnetList(inspectResult.stdout)
}

export async function findContainerId(
  context: CommandContext,
  projectName: string,
  service: StackService,
): Promise<string> {
  const spec = containerIdSpec({
    service,
    projectName,
    root: context.root,
    env: context.env,
  })
  const result = requireSuccess(spec, await context.runCommand(spec))
  return parseSingleContainerId(result.stdout, service)
}

export async function findContainerIds(
  context: CommandContext,
  projectName: string,
): Promise<Record<StackService, string>> {
  return {
    postgres: await findContainerId(context, projectName, 'postgres'),
    migrate: await findContainerId(context, projectName, 'migrate'),
    backend: await findContainerId(context, projectName, 'backend'),
    web: await findContainerId(context, projectName, 'web'),
  }
}

export async function readContainerState(
  context: CommandContext,
  containerId: string,
): Promise<ContainerState> {
  const spec = inspectStateSpec({ containerId, root: context.root, env: context.env })
  const result = requireSuccess(spec, await context.runCommand(spec))
  return parseContainerState(result.stdout)
}

export async function readPublishedPorts(
  context: CommandContext,
  containerId: string,
): Promise<PublishedPort[]> {
  const spec = inspectPortsSpec({ containerId, root: context.root, env: context.env })
  const result = requireSuccess(spec, await context.runCommand(spec))
  return parsePublishedPorts(result.stdout)
}

export async function readContainerNetworks(
  context: CommandContext,
  containerId: string,
): Promise<ContainerNetwork[]> {
  const spec = inspectNetworksSpec({ containerId, root: context.root, env: context.env })
  const result = requireSuccess(spec, await context.runCommand(spec))
  return parseContainerNetworks(result.stdout)
}

export async function execContainer(
  context: CommandContext,
  containerId: string,
  args: string[],
): Promise<string> {
  const spec = execSpec({ containerId, args, root: context.root, env: context.env })
  const result = requireSuccess(spec, await context.runCommand(spec))
  return result.stdout
}

export interface CurlOptions {
  headers?: Record<string, string>
  headersOnly?: boolean
}

export async function execCurl(
  context: CommandContext,
  containerId: string,
  url: string,
  options: CurlOptions = {},
): Promise<HttpResponse> {
  const args = ['curl', '-sS']
  if (options.headersOnly) {
    args.push('-D', '-', '-o', '/dev/null')
  } else {
    args.push('-i')
  }
  args.push('--max-time', '10')
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    args.push('-H', `${name}: ${value}`)
  }
  args.push(url)
  const output = await execContainer(context, containerId, args)
  return parseCurlResponse(output)
}

async function containerLogsTail(
  context: CommandContext,
  containerId: string,
  tail: number,
): Promise<string> {
  const spec = logsSpec({
    containerId,
    tail,
    root: context.root,
    env: context.env,
  })
  const result = await context.runCommand(spec)
  if (result.status !== 0) {
    return ''
  }
  return result.stdout.trim()
}

async function collectStackLogs(
  context: CommandContext,
  ids: Record<StackService, string>,
): Promise<string[]> {
  const lines: string[] = []
  for (const service of ['migrate', 'backend', 'web'] as const) {
    const logs = await containerLogsTail(context, ids[service], 8)
    if (logs.length === 0) {
      continue
    }
    lines.push(`[${service}] ${logs.replace(/\n/g, '\n[' + service + '] ')}`)
  }
  return lines
}

export interface StartStackOptions extends CommandContext {
  projectName: string
  envFile: string
  mode: ProductionMode
}

export async function startComposeStack(
  options: StartStackOptions,
): Promise<RunningStack> {
  const spec = composeUpSpec({
    root: options.root,
    projectName: options.projectName,
    envFile: options.envFile,
    mode: options.mode,
    env: options.env,
  })
  requireSuccess(spec, await options.runCommand(spec))
  const ids = await findContainerIds(options, options.projectName)
  try {
    const summary = await waitForProductionStack({
      readState: (service) =>
        readContainerState(options, ids[service]),
      now: () => Date.now(),
      sleep,
    })
    return { ids, summary }
  } catch (error) {
    const logs = await collectStackLogs(options, ids)
    throw new Error(
      `${errorMessage(error)}${logs.length > 0 ? `\n${logs.join('\n')}` : ''}`,
      { cause: error },
    )
  }
}
