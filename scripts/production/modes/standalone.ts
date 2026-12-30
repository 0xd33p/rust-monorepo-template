import type { CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import type {
  ProductionPorts,
  RegisterCleanup,
  RunningStack,
} from '../types'
import { verifyProductionSpaInBrowser } from '../checks/browser'
import {
  assertNoProblems,
  runNamedChecks,
  type CheckRunResult,
  type NamedCheck,
} from '../checks/checks'
import { validateApiHeaders, validateSpaHeaders } from '../checks/headers'
import { httpRequest, extractAssetPaths } from '../checks/http'
import {
  errorEnvelopeProblems,
  indexHtmlProblems,
  jsonOkProblems,
  migrationCountProblems,
  noPublishedPortsProblems,
  nonRootUidProblems,
  redirectProblems,
  webPublishedPortsProblems,
} from '../checks/responses'
import {
  execContainer,
  readPublishedPorts,
  type CommandContext,
} from '../docker/stack'
import {
  productionPostgresDb,
  productionPostgresUser,
} from '../setup/env'

export interface StandaloneCheckOptions {
  root: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  registerCleanup: RegisterCleanup
  stack: RunningStack
  ports: ProductionPorts
  expectedMigrationCount: number
  log: (line: string) => void
}

export async function runStandaloneChecks(
  options: StandaloneCheckOptions,
): Promise<CheckRunResult[]> {
  const context: CommandContext = {
    root: options.root,
    env: options.env,
    runCommand: options.runCommand,
  }
  const { ids } = options.stack
  const httpsOrigin = `https://localhost:${options.ports.https}`
  const httpOrigin = `http://localhost:${options.ports.http}`
  const getHttps = (path: string) =>
    httpRequest(`${httpsOrigin}${path}`, { insecure: true })
  let rootHtml = ''
  const checks: NamedCheck[] = [
    {
      name: 'published ports',
      run: async () => {
        const webPorts = await readPublishedPorts(context, ids.web)
        const backendPorts = await readPublishedPorts(context, ids.backend)
        const postgresPorts = await readPublishedPorts(context, ids.postgres)
        assertNoProblems([
          ...webPublishedPortsProblems(webPorts, options.ports),
          ...noPublishedPortsProblems(backendPorts, 'backend'),
          ...noPublishedPortsProblems(postgresPorts, 'postgres'),
        ])
        return `web http=${options.ports.http}, https=${options.ports.https}; backend and postgres none`
      },
    },
    {
      name: 'HTTP redirect to HTTPS',
      run: async () => {
        const response = await httpRequest(`${httpOrigin}/notes?from=smoke`)
        assertNoProblems(redirectProblems(response, '/notes?from=smoke'))
        return `${response.status} -> ${response.headers.location}`
      },
    },
    {
      name: 'HTTPS SPA and headers',
      run: async () => {
        const response = await getHttps('/')
        assertNoProblems([
          ...(response.status === 200
            ? []
            : [`expected HTTP 200, got ${response.status}`]),
          ...indexHtmlProblems(response.body),
          ...validateSpaHeaders(response.headers, { hsts: true }),
        ])
        rootHtml = response.body
        return '200, internal CA, CSP + security headers + HSTS'
      },
    },
    {
      name: 'HTTPS static asset headers',
      run: async () => {
        const assetPaths = extractAssetPaths(rootHtml)
        const assetPath =
          assetPaths.find((path) => path.endsWith('.css')) ?? assetPaths[0]
        if (!assetPath) {
          throw new Error('expected index.html to reference a /assets file')
        }
        const response = await getHttps(assetPath)
        assertNoProblems([
          ...(response.status === 200
            ? []
            : [`expected HTTP 200, got ${response.status}`]),
          ...validateSpaHeaders(response.headers, { hsts: true }),
        ])
        return `${assetPath} 200, CSP + security headers + HSTS`
      },
    },
    {
      name: 'SPA deep links',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/notes', '/setup']) {
          const response = await getHttps(path)
          if (response.status !== 200) {
            problems.push(`${path} expected HTTP 200, got ${response.status}`)
          }
          problems.push(
            ...indexHtmlProblems(response.body).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
          problems.push(
            ...validateSpaHeaders(response.headers, { hsts: true }).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
        }
        assertNoProblems(problems)
        return '/notes 200, /setup 200, SPA fallback headers'
      },
    },
    {
      name: 'API health and readiness',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/api/health', '/api/ready']) {
          const response = await getHttps(path)
          problems.push(
            ...jsonOkProblems(response, 200).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
          problems.push(
            ...validateApiHeaders(response.headers, { hsts: true }).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
        }
        assertNoProblems(problems)
        return 'health 200, ready 200, backend CSP + headers + HSTS'
      },
    },
    {
      name: 'API unknown path envelope',
      run: async () => {
        const response = await getHttps('/api/smoke-unknown')
        assertNoProblems([
          ...errorEnvelopeProblems(response, 404, 'not_found'),
          ...validateApiHeaders(response.headers, { hsts: true }),
        ])
        return '404 not_found JSON envelope, backend headers + HSTS'
      },
    },
    {
      name: 'metrics hidden',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/metrics', '/metrics/foo']) {
          const response = await getHttps(path)
          if (response.status !== 404) {
            problems.push(`${path} expected HTTP 404, got ${response.status}`)
          }
          if (
            response.body.includes('# HELP') ||
            response.body.includes('# TYPE')
          ) {
            problems.push(`${path} returned Prometheus metrics output`)
          }
        }
        assertNoProblems(problems)
        return '/metrics 404, /metrics/foo 404'
      },
    },
    {
      name: 'backend non-root',
      run: async () => {
        const uid = await execContainer(context, ids.backend, ['id', '-u'])
        assertNoProblems(nonRootUidProblems(uid))
        return `uid=${uid.trim()}`
      },
    },
    {
      name: 'migrations applied',
      run: async () => {
        const output = await execContainer(context, ids.postgres, [
          'psql',
          '-U',
          productionPostgresUser,
          '-d',
          productionPostgresDb,
          '-tAc',
          'select count(*) from _sqlx_migrations',
        ])
        assertNoProblems(
          migrationCountProblems(output, options.expectedMigrationCount),
        )
        return `${output.trim()}/${options.expectedMigrationCount} migrations`
      },
    },
    {
      name: 'browser SPA over HTTPS',
      run: () =>
        verifyProductionSpaInBrowser(httpsOrigin, {
          registerCleanup: options.registerCleanup,
        }),
    },
  ]
  return runNamedChecks(checks, options.log)
}
