import type { ComponentType } from 'react'
import type { User } from './api/auth'

export interface ProductRouteProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
}

export interface ProductRouteDefinition {
  readonly path: string
  readonly component: ComponentType<ProductRouteProps>
}

export interface ProductModule {
  readonly homePath: string
  readonly routes: readonly ProductRouteDefinition[]
}

const reservedPrefixes = ['/setup', '/login', '/register'] as const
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

export function defineProductModule(product: ProductModule): ProductModule {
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
    paths.add(route.path)
    routes.push(Object.freeze({ ...route }))
  }
  if (!paths.has(product.homePath)) {
    throw new Error(
      `Product home path ${product.homePath} must be a registered product route`,
    )
  }
  return Object.freeze({
    homePath: product.homePath,
    routes: Object.freeze(routes),
  })
}

export function isRegisteredProductPath(
  pathname: string,
  product: ProductModule,
): boolean {
  return product.routes.some((route) => route.path === pathname)
}
