import { requireSuccess, type CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import { externalAuthIpMaxRequests } from '../setup/env'
import type {
  HttpResponse,
  ModeResources,
  ProductionImages,
  RunningStack,
} from '../types'
import { assertNoProblems, runStep } from '../checks/checks'
import { errorEnvelopeProblems } from '../checks/responses'
import {
  connectNetworkSpec,
  createNetworkSpec,
  runHelperContainerSpec,
  type LabelValue,
} from '../docker/peer-commands'
import {
  execCurl,
  readContainerNetworks,
  type CommandContext,
} from '../docker/stack'

export interface ExternalProxySetupOptions {
  root: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  stack: RunningStack
  images: ProductionImages
  proxySubnet: string
  helperNetworkName: string
  trustedHelperName: string
  untrustedHelperName: string
  smokeLabel: LabelValue
  resources: ModeResources
}

export interface ExternalProxyPeers {
  proxyOrigin: string
  appOrigin: string
}

export async function prepareExternalProxyPeers(
  options: ExternalProxySetupOptions,
): Promise<ExternalProxyPeers> {
  const context: CommandContext = {
    root: options.root,
    env: options.env,
    runCommand: options.runCommand,
  }
  const { ids } = options.stack
  await runStep('create simulated proxy network', async () => {
    const spec = createNetworkSpec({
      name: options.helperNetworkName,
      subnet: options.proxySubnet,
      label: options.smokeLabel,
      root: options.root,
      env: options.env,
    })
    requireSuccess(spec, await options.runCommand(spec))
    options.resources.networks.push(options.helperNetworkName)
  })
  await runStep('attach web container to simulated proxy network', async () => {
    const spec = connectNetworkSpec({
      network: options.helperNetworkName,
      containerId: ids.web,
      root: options.root,
      env: options.env,
    })
    requireSuccess(spec, await options.runCommand(spec))
  })
  const containerNetworks = await readContainerNetworks(context, ids.web)
  const proxyNetwork = containerNetworks.find(
    (network) => network.name === options.helperNetworkName,
  )
  const appNetwork = containerNetworks.find(
    (network) => network.name !== options.helperNetworkName,
  )
  if (!proxyNetwork?.ipAddress || !appNetwork?.ipAddress) {
    const actual = containerNetworks
      .map((network) => `${network.name}=${network.ipAddress}`)
      .join(', ')
    throw new Error(
      `expected web container on app and proxy networks, got ${actual || 'none'}`,
    )
  }
  const startHelper = async (name: string, network: string) => {
    options.resources.helperContainers.push(name)
    const spec = runHelperContainerSpec({
      name,
      image: options.images.backend,
      network,
      label: options.smokeLabel,
      root: options.root,
      env: options.env,
    })
    requireSuccess(spec, await options.runCommand(spec))
  }
  await runStep('start simulated proxy peer', () =>
    startHelper(options.trustedHelperName, options.helperNetworkName),
  )
  await runStep('start untrusted direct peer', () =>
    startHelper(options.untrustedHelperName, appNetwork.name),
  )
  return {
    proxyOrigin: `http://${proxyNetwork.ipAddress}:8080`,
    appOrigin: `http://${appNetwork.ipAddress}:8080`,
  }
}

export interface ClientIpCheckOptions {
  context: CommandContext
  proxyOrigin: string
  appOrigin: string
  trustedHelperName: string
  untrustedHelperName: string
}

export async function checkTrustedProxyClientIps(
  options: ClientIpCheckOptions,
): Promise<string> {
  const max = externalAuthIpMaxRequests
  const expected = [...Array<number>(max).fill(200), 429]
  const trustedUrl = `${options.proxyOrigin}/api/setup/status`
  const untrustedUrl = `${options.appOrigin}/api/setup/status`
  const fetchSequence = async (
    container: string,
    url: string,
    forwards: string[],
  ): Promise<HttpResponse[]> => {
    const responses: HttpResponse[] = []
    for (const forwarded of forwards) {
      responses.push(
        await execCurl(options.context, container, url, {
          headers: { 'X-Forwarded-For': forwarded },
        }),
      )
    }
    return responses
  }
  const trustedA = await fetchSequence(
    options.trustedHelperName,
    trustedUrl,
    Array.from({ length: max + 1 }, () => '198.51.100.10'),
  )
  const trustedB = await fetchSequence(
    options.trustedHelperName,
    trustedUrl,
    Array.from({ length: max + 1 }, () => '198.51.100.20'),
  )
  const untrusted = await fetchSequence(
    options.untrustedHelperName,
    untrustedUrl,
    Array.from(
      { length: max + 1 },
      (_value, index) => ['198.51.100.10', '198.51.100.99'][index % 2],
    ),
  )
  const problems: string[] = []
  const checkSequence = (label: string, responses: HttpResponse[]) => {
    const actual = responses.map((response) => response.status)
    if (actual.join(',') !== expected.join(',')) {
      problems.push(
        `${label} expected statuses ${expected.join(',')}, got ${actual.join(',')}`,
      )
    }
  }
  checkSequence('trusted client A', trustedA)
  checkSequence('trusted client B', trustedB)
  checkSequence('untrusted peer (forged X-Forwarded-For)', untrusted)
  problems.push(
    ...errorEnvelopeProblems(
      trustedA[trustedA.length - 1],
      429,
      'rate_limited',
    ).map((problem) => `trusted client A rate limit: ${problem}`),
  )
  problems.push(
    ...errorEnvelopeProblems(
      untrusted[untrusted.length - 1],
      429,
      'rate_limited',
    ).map((problem) => `untrusted peer rate limit: ${problem}`),
  )
  assertNoProblems(problems)
  return `trusted A=${trustedA.map((r) => r.status).join(',')}; trusted B=${trustedB.map((r) => r.status).join(',')}; untrusted=${untrusted.map((r) => r.status).join(',')}; forged X-Forwarded-For ignored`
}
