import type { StackService } from '../types'
import {
  assertNoProblems,
  type NamedCheck,
} from '../checks/checks'
import { validateApiHeaders, validateSpaHeaders } from '../checks/headers'
import { extractAssetPaths } from '../checks/http'
import {
  errorEnvelopeProblems,
  indexHtmlProblems,
  jsonOkProblems,
  noPublishedPortsProblems,
} from '../checks/responses'
import {
  execCurl,
  readPublishedPorts,
  type CommandContext,
} from '../docker/stack'

export interface ExternalCheckListOptions {
  context: CommandContext
  ids: Record<StackService, string>
  proxyOrigin: string
  appOrigin: string
  trustedHelperName: string
  untrustedHelperName: string
}

export function buildExternalHttpChecks(
  options: ExternalCheckListOptions,
): NamedCheck[] {
  const { ids, context, proxyOrigin, appOrigin } = options
  const curl = (
    container: string,
    url: string,
    headers?: Record<string, string>,
  ) => execCurl(context, container, url, { headers })
  const curlHeadersOnly = (
    container: string,
    url: string,
    headers?: Record<string, string>,
  ) => execCurl(context, container, url, { headers, headersOnly: true })
  let rootHtml = ''

  const checks: NamedCheck[] = [
    {
      name: 'published ports',
      run: async () => {
        const problems: string[] = []
        for (const [name, id] of [
          ['web', ids.web],
          ['backend', ids.backend],
          ['postgres', ids.postgres],
        ] as const) {
          const ports = await readPublishedPorts(context, id)
          problems.push(...noPublishedPortsProblems(ports, name))
        }
        assertNoProblems(problems)
        return 'web, backend, and postgres none'
      },
    },
    {
      name: 'HTTP-only SPA and headers',
      run: async () => {
        const response = await curl(
          options.trustedHelperName,
          `${proxyOrigin}/`,
        )
        assertNoProblems([
          ...(response.status === 200
            ? []
            : [
                `expected HTTP 200 with no TLS redirect, got ${response.status}`,
              ]),
          ...indexHtmlProblems(response.body),
          ...validateSpaHeaders(response.headers, { hsts: false }),
          ...(response.headers.location
            ? [`unexpected Location header "${response.headers.location}"`]
            : []),
        ])
        rootHtml = response.body
        return '200, SPA headers without HSTS or TLS redirect'
      },
    },
    {
      name: 'HTTP-only static asset headers',
      run: async () => {
        const assetPaths = extractAssetPaths(rootHtml)
        const assetPath =
          assetPaths.find((path) => path.endsWith('.css')) ?? assetPaths[0]
        if (!assetPath) {
          throw new Error('expected index.html to reference a /assets file')
        }
        const response = await curlHeadersOnly(
          options.trustedHelperName,
          `${proxyOrigin}${assetPath}`,
        )
        assertNoProblems([
          ...(response.status === 200
            ? []
            : [`expected HTTP 200, got ${response.status}`]),
          ...validateSpaHeaders(response.headers, { hsts: false }),
        ])
        return `${assetPath} 200, headers without HSTS`
      },
    },
    {
      name: 'HTTP-only SPA deep links',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/notes', '/setup']) {
          const response = await curl(
            options.trustedHelperName,
            `${proxyOrigin}${path}`,
          )
          if (response.status !== 200) {
            problems.push(`${path} expected HTTP 200, got ${response.status}`)
          }
          problems.push(
            ...indexHtmlProblems(response.body).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
          problems.push(
            ...validateSpaHeaders(response.headers, { hsts: false }).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
        }
        assertNoProblems(problems)
        return '/notes 200, /setup 200, SPA fallback headers'
      },
    },
    {
      name: 'HTTP-only API and unknown path',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/api/health', '/api/ready']) {
          const response = await curl(
            options.trustedHelperName,
            `${proxyOrigin}${path}`,
          )
          problems.push(
            ...jsonOkProblems(response, 200).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
          problems.push(
            ...validateApiHeaders(response.headers, { hsts: false }).map(
              (problem) => `${path}: ${problem}`,
            ),
          )
        }
        const unknown = await curl(
          options.trustedHelperName,
          `${proxyOrigin}/api/smoke-unknown`,
        )
        problems.push(
          ...errorEnvelopeProblems(unknown, 404, 'not_found').map(
            (problem) => `/api/smoke-unknown: ${problem}`,
          ),
        )
        problems.push(
          ...validateApiHeaders(unknown.headers, { hsts: false }).map(
            (problem) => `/api/smoke-unknown: ${problem}`,
          ),
        )
        assertNoProblems(problems)
        return 'health 200, ready 200, unknown 404 envelope, backend headers without HSTS'
      },
    },
    {
      name: 'metrics hidden',
      run: async () => {
        const problems: string[] = []
        for (const path of ['/metrics', '/metrics/foo']) {
          const response = await curl(
            options.trustedHelperName,
            `${proxyOrigin}${path}`,
          )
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
      name: 'untrusted peer reaches web',
      run: async () => {
        const response = await curl(
          options.untrustedHelperName,
          `${appOrigin}/`,
        )
        assertNoProblems([
          ...(response.status === 200
            ? []
            : [`expected HTTP 200, got ${response.status}`]),
          ...indexHtmlProblems(response.body),
          ...validateSpaHeaders(response.headers, { hsts: false }),
        ])
        return '200, SPA headers'
      },
    },
  ]
  return checks
}
