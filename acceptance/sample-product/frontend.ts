import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function writeFrontendProduct(root: string): Promise<void> {
  await writeFile(
    join(root, 'frontend/src/product/ProjectsPage.tsx'),
    `import { Button } from '@/components/ui/button'
import { logout } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import type { ProductRouteProps } from '../routing'

export default function ProjectsPage({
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
    <main>
      <h1>{product.name}</h1>
      <p>{user.email}</p>
      <Button type="button" onClick={handleSignOut}>
        Đăng xuất
      </Button>
    </main>
  )
}
`,
  )
  await writeFile(
    join(root, 'frontend/src/product/index.ts'),
    `import { defineProductModule } from '../routing'
import ProjectsPage from './ProjectsPage'

export const product = defineProductModule({
  name: 'Sample Product',
  pageTitle: 'Sample Product',
  logo: '/logo-square-light.svg',
  homePath: '/projects',
  permissionLabels: {
    'projects:read': 'Xem dự án',
  },
  authCopy: {
    loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
    registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
  },
  routes: [{ path: '/projects', label: 'Dự án', component: ProjectsPage }],
})
`,
  )
  await mkdir(join(root, 'acceptance/product'), { recursive: true })
  await writeFile(
    join(root, 'acceptance/product/config.ts'),
    `import { messages as templateMessages } from '../config'

export {
  acceptancePassword,
  baseUrl,
  desktopViewport,
  viewports,
  type Viewport,
} from '../config'

export const productConfig = {
  name: 'Sample Product',
  pageTitle: 'Sample Product',
  logo: '/logo-square-light.svg',
  homePath: '/projects',
  homeLinkLabel: 'Về Sample Product',
  routeLabels: {
    '/projects': 'Dự án',
  },
  permissionCodes: ['projects:read'],
  permissionLabels: {
    'projects:read': 'Xem dự án',
  },
  authCopy: {
    loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
    registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
  },
} as const

export const messages = {
  ...templateMessages,
} as const
`,
  )
  await writeFile(
    join(root, 'acceptance/product/index.ts'),
    `import type { Browser } from 'playwright'
import type { AcceptanceRun } from '../assertions'
import { productConfig } from './config'

export { productConfig }

export async function runProductAcceptance(
  _run: AcceptanceRun,
  _browser: Browser,
  _runId: string,
  _signal: AbortSignal,
): Promise<void> {}
`,
  )
}
