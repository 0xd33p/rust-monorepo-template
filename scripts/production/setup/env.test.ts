import { expect, test } from 'bun:test'
import {
  generatePostgresPassword,
  renderProductionEnv,
  resolveProductionImages,
  sanitizeComposeEnv,
} from './env'

const baseInput = {
  ports: { http: 41000, https: 41001 },
  appSubnet: '172.31.4.0/24',
  proxySubnet: '172.31.5.0/24',
  postgresPassword: 'secret-password_123',
  images: {
    backend: 'ghcr.io/example/backend:sha',
    web: 'ghcr.io/example/web:sha',
  },
  authIpMaxRequests: 2,
}

function parseEnv(content: string): Record<string, string> {
  return Object.fromEntries(
    content
      .trimEnd()
      .split('\n')
      .map((line) => {
        const separator = line.indexOf('=')
        return [line.slice(0, separator), line.slice(separator + 1)]
      }),
  )
}

test('renderProductionEnv renders standalone mode with generated secret and consistent trust', () => {
  const env = parseEnv(
    renderProductionEnv({ ...baseInput, mode: 'standalone' }),
  )
  expect(env).toEqual({
    SITE_ADDRESS: 'localhost',
    APP_ORIGIN: 'https://localhost:41001',
    API_UPSTREAM: 'http://backend:3000',
    WEB_TRUSTED_PROXIES: '127.0.0.1/32',
    HTTP_PORT: '41000',
    HTTPS_PORT: '41001',
    BACKEND_IMAGE: 'ghcr.io/example/backend:sha',
    WEB_IMAGE: 'ghcr.io/example/web:sha',
    POSTGRES_USER: 'app',
    POSTGRES_DB: 'app',
    POSTGRES_PASSWORD: 'secret-password_123',
    PRODUCTION_SUBNET: '172.31.4.0/24',
    TRUSTED_PROXIES: '172.31.4.0/24',
    COOKIE_SECURE: 'true',
    LOG_FILTER: 'info',
    METRICS_BIND_ADDR: '0.0.0.0:9100',
    AUTH_IP_MAX_REQUESTS: '2',
    AUTH_IP_WINDOW_SECS: '60',
  })
})

test('renderProductionEnv renders external-proxy mode with proxy subnet in both trust lists', () => {
  const env = parseEnv(
    renderProductionEnv({ ...baseInput, mode: 'external' }),
  )
  expect(env.SITE_ADDRESS).toBe('http://:8080')
  expect(env.APP_ORIGIN).toBe('https://localhost')
  expect(env.WEB_TRUSTED_PROXIES).toBe('172.31.5.0/24')
  expect(env.TRUSTED_PROXIES).toBe('172.31.4.0/24,172.31.5.0/24')
  expect(env.PRODUCTION_SUBNET).toBe('172.31.4.0/24')
  expect(env.HTTP_PORT).toBe('41000')
  expect(env.HTTPS_PORT).toBe('41001')
})

test('renderProductionEnv rejects an empty or non URL-safe PostgreSQL password', () => {
  expect(() =>
    renderProductionEnv({
      ...baseInput,
      mode: 'standalone',
      postgresPassword: '',
    }),
  ).toThrow('POSTGRES_PASSWORD must be a URL-safe non-empty value')
  expect(() =>
    renderProductionEnv({
      ...baseInput,
      mode: 'standalone',
      postgresPassword: 'has space',
    }),
  ).toThrow('POSTGRES_PASSWORD must be a URL-safe non-empty value')
})

test('generatePostgresPassword returns distinct URL-safe hex secrets', () => {
  const first = generatePostgresPassword()
  const second = generatePostgresPassword()
  expect(first).toMatch(/^[0-9a-f]{48}$/)
  expect(second).toMatch(/^[0-9a-f]{48}$/)
  expect(first).not.toBe(second)
})

test('resolveProductionImages reads overrides from the environment with local defaults', () => {
  expect(resolveProductionImages({})).toEqual({
    backend: 'app-backend:local',
    web: 'app-web:local',
  })
  expect(
    resolveProductionImages({
      BACKEND_IMAGE: ' ghcr.io/acme/backend:main ',
      WEB_IMAGE: 'ghcr.io/acme/web:main',
    }),
  ).toEqual({
    backend: 'ghcr.io/acme/backend:main',
    web: 'ghcr.io/acme/web:main',
  })
  expect(
    resolveProductionImages({ BACKEND_IMAGE: '  ', WEB_IMAGE: '' }),
  ).toEqual({
    backend: 'app-backend:local',
    web: 'app-web:local',
  })
})

test('sanitizeComposeEnv removes production variables, preserves unrelated ones, and sets the project', () => {
  const input: NodeJS.ProcessEnv = {
    PATH: '/usr/bin',
    DOCKER_HOST: 'unix:///var/run/docker.sock',
    SITE_ADDRESS: 'from-shell',
    APP_ORIGIN: 'from-shell',
    POSTGRES_PASSWORD: 'from-shell',
    TRUSTED_PROXIES: 'from-shell',
    BACKEND_IMAGE: 'from-shell',
    AUTH_IP_MAX_REQUESTS: '999',
    COMPOSE_PROJECT_NAME: 'dev',
    COMPOSE_FILE: 'compose.yaml',
  }
  const sanitized = sanitizeComposeEnv(input, 'production-smoke-1')
  expect(sanitized).toEqual({
    PATH: '/usr/bin',
    DOCKER_HOST: 'unix:///var/run/docker.sock',
    COMPOSE_PROJECT_NAME: 'production-smoke-1',
  })
  expect(input.SITE_ADDRESS).toBe('from-shell')
})
