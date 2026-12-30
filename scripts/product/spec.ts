export interface ProductAuthCopy {
  loginDescription: string
  registerDescription: string
}

export interface ProductSpecInput {
  slug: string
  name: string
  pageTitle: string
  routePath: string
  routeLabel: string
  permissionCode: string
  permissionLabel: string
  authCopy?: ProductAuthCopy
  permissionDescription?: string
  logo?: string
  homeLinkLabel?: string
}

export interface ProductSpec {
  slug: string
  name: string
  pageTitle: string
  routePath: string
  routeLabel: string
  permissionCode: string
  permissionLabel: string
  authCopy: ProductAuthCopy
  permissionDescription: string
  logo: string
  homeLinkLabel: string
}

export interface ProductIdentifiers {
  permissionType: string
  operationVariant: string
  operationName: string
  handlerName: string
  moduleFile: string
  pageComponent: string
  pageFile: string
  apiPath: string
  emailSlug: string
  slugWords: string
}

export const defaultProductAuthCopy: ProductAuthCopy = {
  loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
  registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
}

const slugPattern = /^[a-z][a-z0-9_]*$/
const permissionCodePattern = /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/
const routePathPattern = /^\/[A-Za-z0-9_~-]+(?:\/[A-Za-z0-9_~-]+)*$/
const reservedRoutePrefixes = [
  '/setup',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/change-password',
] as const

function isReservedProductRoute(routePath: string): boolean {
  if (routePath === '/admin' || routePath.startsWith('/admin/')) {
    return true
  }
  return reservedRoutePrefixes.some(
    (prefix) => routePath === prefix || routePath.startsWith(`${prefix}/`),
  )
}

function requireText(value: string, field: string): string {
  if (value.trim() === '') {
    throw new Error(`Product ${field} must not be empty`)
  }
  return value
}

function pascalCase(slug: string): string {
  return slug
    .split('_')
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join('')
}

export function defineProductSpec(input: ProductSpecInput): ProductSpec {
  const slug = requireText(input.slug, 'slug')
  if (!slugPattern.test(slug)) {
    throw new Error(
      `Product slug ${slug} must start with a lowercase letter and use lowercase letters, digits, or underscores`,
    )
  }
  const routePath = requireText(input.routePath, 'route path')
  if (!routePathPattern.test(routePath)) {
    throw new Error(`Product route ${routePath} must be an absolute static path`)
  }
  if (isReservedProductRoute(routePath)) {
    throw new Error(`Product route ${routePath} is reserved`)
  }
  const name = requireText(input.name, 'name')
  const permissionCode = requireText(input.permissionCode, 'permission code')
  if (!permissionCodePattern.test(permissionCode)) {
    throw new Error(
      `Product permission code ${permissionCode} must look like resource:action using lowercase letters, digits, hyphens, or underscores`,
    )
  }
  const authCopy = input.authCopy ?? defaultProductAuthCopy
  return {
    slug,
    name,
    pageTitle: requireText(input.pageTitle, 'page title'),
    routePath,
    routeLabel: requireText(input.routeLabel, 'route label'),
    permissionCode,
    permissionLabel: requireText(input.permissionLabel, 'permission label'),
    authCopy: {
      loginDescription: requireText(
        authCopy.loginDescription,
        'login description',
      ),
      registerDescription: requireText(
        authCopy.registerDescription,
        'register description',
      ),
    },
    permissionDescription:
      input.permissionDescription ?? `Read ${slug.replace(/_/g, ' ')}`,
    logo: requireText(input.logo ?? '/logo-square-light.svg', 'logo'),
    homeLinkLabel: requireText(
      input.homeLinkLabel ?? `Về ${name}`,
      'home link label',
    ),
  }
}

export function productIdentifiers(spec: ProductSpec): ProductIdentifiers {
  const pascal = pascalCase(spec.slug)
  return {
    permissionType: `${pascal}Read`,
    operationVariant: `${pascal}List`,
    operationName: `${spec.slug}_list`,
    handlerName: `list_${spec.slug}`,
    moduleFile: `${spec.slug}.rs`,
    pageComponent: `${pascal}Page`,
    pageFile: `${pascal}Page.tsx`,
    apiPath: `/api${spec.routePath}`,
    emailSlug: spec.slug.replace(/_/g, '-'),
    slugWords: spec.slug.replace(/_/g, ' '),
  }
}

export function singleQuoted(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
  return `'${escaped}'`
}

export function doubleQuoted(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
  return `"${escaped}"`
}
