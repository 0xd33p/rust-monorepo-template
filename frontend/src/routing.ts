import type { ComponentType } from 'react'
import type { User } from './api/auth'

export interface ProductRouteProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
}

export interface ProductRouteDefinition {
  readonly path: string
  readonly label: string
  readonly component: ComponentType<ProductRouteProps>
}

export interface ProductRouteInput {
  readonly path: string
  readonly label?: string
  readonly component: ComponentType<ProductRouteProps>
}

export interface ProductAuthCopy {
  readonly loginDescription: string
  readonly registerDescription: string
}

export interface ProductModule {
  readonly name: string
  readonly pageTitle: string
  readonly logo: string
  readonly homePath: string
  readonly permissionLabels: Readonly<Record<string, string>>
  readonly authCopy: ProductAuthCopy
  readonly routes: readonly ProductRouteDefinition[]
}

export interface ProductModuleInput extends Omit<ProductModule, 'routes'> {
  readonly routes: readonly ProductRouteInput[]
}

const reservedPrefixes = [
  '/setup',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/change-password',
] as const
const productPathPattern = /^\/[A-Za-z0-9_~-]+(?:\/[A-Za-z0-9_~-]+)*$/

export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/')
}

function isReservedPath(path: string): boolean {
  if (path === '/' || isAdminPath(path)) {
    return true
  }
  return reservedPrefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  )
}

function requireText(value: string, field: string): string {
  if (value.trim() === '') {
    throw new Error(`Product ${field} must not be empty`)
  }
  return value
}

export function defineProductModule(product: ProductModuleInput): ProductModule {
  const routes: ProductRouteDefinition[] = []
  const paths = new Set<string>()
  for (const route of product.routes) {
    if (isReservedPath(route.path)) {
      throw new Error(`Product route ${route.path} is reserved`)
    }
    if (!productPathPattern.test(route.path)) {
      throw new Error(
        `Product route ${route.path} must be an absolute static path`,
      )
    }
    if (paths.has(route.path)) {
      throw new Error(`Duplicate product route ${route.path}`)
    }
    const label = requireText(route.label ?? '', `route ${route.path} label`)
    paths.add(route.path)
    routes.push(Object.freeze({ ...route, label }))
  }
  if (!paths.has(product.homePath)) {
    throw new Error(
      `Product home path ${product.homePath} must be a registered product route`,
    )
  }

  const permissionEntries = Object.entries(product.permissionLabels)
  for (const [code, label] of permissionEntries) {
    if (code.trim() === '' || label.trim() === '') {
      throw new Error(
        'Product permission labels must have non-empty codes and labels',
      )
    }
  }
  const permissionLabels = Object.freeze(
    Object.fromEntries(permissionEntries),
  )
  const authCopy = Object.freeze({
    loginDescription: requireText(
      product.authCopy.loginDescription,
      'login description',
    ),
    registerDescription: requireText(
      product.authCopy.registerDescription,
      'register description',
    ),
  })

  return Object.freeze({
    name: requireText(product.name, 'name'),
    pageTitle: requireText(product.pageTitle, 'page title'),
    logo: requireText(product.logo, 'logo'),
    homePath: product.homePath,
    permissionLabels,
    authCopy,
    routes: Object.freeze(routes),
  })
}

export function isRegisteredProductPath(
  pathname: string,
  product: ProductModule,
): boolean {
  return product.routes.some((route) => route.path === pathname)
}
