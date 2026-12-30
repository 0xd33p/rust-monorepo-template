import { randomBytes } from 'node:crypto'
import type {
  ProductionImages,
  ProductionMode,
  ProductionPorts,
} from '../types'

export interface ProductionEnvInput {
  mode: ProductionMode
  ports: ProductionPorts
  appSubnet: string
  proxySubnet: string
  postgresPassword: string
  images: ProductionImages
  authIpMaxRequests: number
}

const productionStackEnvKeys = [
  'SITE_ADDRESS',
  'APP_ORIGIN',
  'API_UPSTREAM',
  'WEB_TRUSTED_PROXIES',
  'HTTP_PORT',
  'HTTPS_PORT',
  'BACKEND_IMAGE',
  'WEB_IMAGE',
  'POSTGRES_USER',
  'POSTGRES_DB',
  'POSTGRES_PASSWORD',
  'PRODUCTION_SUBNET',
  'TRUSTED_PROXIES',
  'COOKIE_SECURE',
  'LOG_FILTER',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_TLS',
  'SMTP_USERNAME',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'METRICS_BIND_ADDR',
  'SESSION_IDLE_TIMEOUT_SECS',
  'SESSION_ABSOLUTE_TIMEOUT_SECS',
  'AUTH_IP_MAX_REQUESTS',
  'AUTH_IP_WINDOW_SECS',
  'LOGIN_MAX_FAILURES',
  'LOGIN_LOCKOUT_SECS',
  'PASSWORD_RESET_TTL_SECS',
  'PASSWORD_RESET_COOLDOWN_SECS',
  'EMAIL_VERIFICATION_TTL_SECS',
  'EMAIL_VERIFICATION_COOLDOWN_SECS',
  'COMPOSE_PROJECT_NAME',
  'COMPOSE_FILE',
  'COMPOSE_ENV_FILES',
  'COMPOSE_PROFILES',
] as const

const urlSafePasswordPattern = /^[A-Za-z0-9._~-]+$/

export const productionPostgresUser = 'app'
export const productionPostgresDb = 'app'
export const standaloneAuthIpMaxRequests = 20
export const externalAuthIpMaxRequests = 2

export function generatePostgresPassword(): string {
  return randomBytes(24).toString('hex')
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function resolveProductionImages(
  processEnv: NodeJS.ProcessEnv,
): ProductionImages {
  return {
    backend: nonEmpty(processEnv.BACKEND_IMAGE) ?? 'app-backend:local',
    web: nonEmpty(processEnv.WEB_IMAGE) ?? 'app-web:local',
  }
}

export function renderProductionEnv(input: ProductionEnvInput): string {
  if (!urlSafePasswordPattern.test(input.postgresPassword)) {
    throw new Error(
      'POSTGRES_PASSWORD must be a URL-safe non-empty value (letters, digits, -, _, ., ~).',
    )
  }
  const standalone = input.mode === 'standalone'
  const values: Record<string, string> = {
    SITE_ADDRESS: standalone ? 'localhost' : 'http://:8080',
    APP_ORIGIN: standalone
      ? `https://localhost:${input.ports.https}`
      : 'https://localhost',
    API_UPSTREAM: 'http://backend:3000',
    WEB_TRUSTED_PROXIES: standalone ? '127.0.0.1/32' : input.proxySubnet,
    HTTP_PORT: String(input.ports.http),
    HTTPS_PORT: String(input.ports.https),
    BACKEND_IMAGE: input.images.backend,
    WEB_IMAGE: input.images.web,
    POSTGRES_USER: productionPostgresUser,
    POSTGRES_DB: productionPostgresDb,
    POSTGRES_PASSWORD: input.postgresPassword,
    PRODUCTION_SUBNET: input.appSubnet,
    TRUSTED_PROXIES: standalone
      ? input.appSubnet
      : `${input.appSubnet},${input.proxySubnet}`,
    COOKIE_SECURE: 'true',
    LOG_FILTER: 'info',
    METRICS_BIND_ADDR: '0.0.0.0:9100',
    AUTH_IP_MAX_REQUESTS: String(input.authIpMaxRequests),
    AUTH_IP_WINDOW_SECS: '60',
  }
  return `${Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')}\n`
}

export function sanitizeComposeEnv(
  processEnv: NodeJS.ProcessEnv,
  projectName: string,
): NodeJS.ProcessEnv {
  const sanitized: NodeJS.ProcessEnv = { ...processEnv }
  for (const key of productionStackEnvKeys) {
    delete sanitized[key]
  }
  sanitized.COMPOSE_PROJECT_NAME = projectName
  return sanitized
}
