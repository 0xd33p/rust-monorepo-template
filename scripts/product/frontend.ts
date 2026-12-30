import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  productIdentifiers,
  singleQuoted,
  type ProductAuthCopy,
  type ProductSpec,
} from './spec'

export interface ProductRouteFields {
  path: string
  label: string
}

export interface ProductModuleFields {
  name: string
  pageTitle: string
  logo: string
  homePath: string
  permissionLabels: Record<string, string>
  authCopy: ProductAuthCopy
  routes: ProductRouteFields[]
}

export function productModuleFields(spec: ProductSpec): ProductModuleFields {
  return {
    name: spec.name,
    pageTitle: spec.pageTitle,
    logo: spec.logo,
    homePath: spec.routePath,
    permissionLabels: { [spec.permissionCode]: spec.permissionLabel },
    authCopy: { ...spec.authCopy },
    routes: [{ path: spec.routePath, label: spec.routeLabel }],
  }
}

export function productPageSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  return `import { Button } from '@/components/ui/button'
import { logout } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import type { ProductRouteProps } from '../routing'

export default function ${identifiers.pageComponent}({
  user,
  onSignedOut,
  onSessionExpired,
}: ProductRouteProps) {
  const product = useProduct()

  async function handleSignOut() {
    try {
      await logout()
      onSignedOut()
    } catch (error) {
      if (isUnauthorized(error)) {
        onSessionExpired()
      }
    }
  }

  return (
    <div>
      <h1>{product.name}</h1>
      <p>{user.email}</p>
      <Button type="button" onClick={handleSignOut}>
        Đăng xuất
      </Button>
    </div>
  )
}
`
}

export function productIndexSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  const fields = productModuleFields(spec)
  const [permissionCode] = Object.keys(fields.permissionLabels)
  const route = fields.routes[0]
  return `import { defineProductModule } from '../routing'
import ${identifiers.pageComponent} from './${identifiers.pageComponent}'

export const product = defineProductModule({
  name: ${singleQuoted(fields.name)},
  pageTitle: ${singleQuoted(fields.pageTitle)},
  logo: ${singleQuoted(fields.logo)},
  homePath: ${singleQuoted(fields.homePath)},
  permissionLabels: {
    ${singleQuoted(permissionCode)}: ${singleQuoted(fields.permissionLabels[permissionCode])},
  },
  authCopy: {
    loginDescription: ${singleQuoted(fields.authCopy.loginDescription)},
    registerDescription: ${singleQuoted(fields.authCopy.registerDescription)},
  },
  routes: [{ path: ${singleQuoted(route.path)}, label: ${singleQuoted(route.label)}, component: ${identifiers.pageComponent} }],
})
`
}

export function acceptanceProductConfigSource(spec: ProductSpec): string {
  const fields = productModuleFields(spec)
  const [permissionCode] = Object.keys(fields.permissionLabels)
  const route = fields.routes[0]
  return `import { messages as templateMessages } from '../config'

export {
  acceptancePassword,
  baseUrl,
  desktopViewport,
  viewports,
  type Viewport,
} from '../config'

export const productConfig = {
  name: ${singleQuoted(fields.name)},
  pageTitle: ${singleQuoted(fields.pageTitle)},
  logo: ${singleQuoted(fields.logo)},
  homePath: ${singleQuoted(fields.homePath)},
  homeLinkLabel: ${singleQuoted(spec.homeLinkLabel)},
  routeLabels: {
    ${singleQuoted(route.path)}: ${singleQuoted(route.label)},
  },
  permissionCodes: [${singleQuoted(permissionCode)}],
  permissionLabels: {
    ${singleQuoted(permissionCode)}: ${singleQuoted(fields.permissionLabels[permissionCode])},
  },
  authCopy: {
    loginDescription: ${singleQuoted(fields.authCopy.loginDescription)},
    registerDescription: ${singleQuoted(fields.authCopy.registerDescription)},
  },
} as const

export const messages = {
  ...templateMessages,
} as const
`
}

export function acceptanceProductIndexSource(): string {
  return `import type { Browser } from 'playwright'
import type { AcceptanceRun } from '../assertions'
import { productConfig } from './config'

export { productConfig }

export async function runProductAcceptance(
  _run: AcceptanceRun,
  _browser: Browser,
  _runId: string,
  _signal: AbortSignal,
): Promise<void> {}
`
}

export async function writeProductFrontend(
  root: string,
  spec: ProductSpec,
): Promise<void> {
  const identifiers = productIdentifiers(spec)
  const productDir = join(root, 'frontend', 'src', 'product')
  await mkdir(productDir, { recursive: true })
  await writeFile(
    join(productDir, identifiers.pageFile),
    productPageSource(spec),
  )
  await writeFile(
    join(productDir, 'index.ts'),
    productIndexSource(spec),
  )
  const acceptanceDir = join(root, 'acceptance', 'product')
  await mkdir(acceptanceDir, { recursive: true })
  await writeFile(
    join(acceptanceDir, 'config.ts'),
    acceptanceProductConfigSource(spec),
  )
  await writeFile(
    join(acceptanceDir, 'index.ts'),
    acceptanceProductIndexSource(),
  )
}
