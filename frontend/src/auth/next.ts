import { isRegisteredProductPath, type ProductModule } from '../routing'

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

export function safeNextPathForOrigin(
  search: string,
  product: ProductModule,
  origin: string,
): string | null {
  const raw = new URLSearchParams(search).get('next')
  if (raw === null) {
    return null
  }
  if (
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    raw.includes('\\') ||
    hasControlCharacter(raw)
  ) {
    return null
  }

  let target: URL
  try {
    target = new URL(raw, origin)
  } catch {
    return null
  }

  if (target.origin !== origin) {
    return null
  }
  const queryIndex = raw.search(/[?#]/)
  const rawPath = queryIndex === -1 ? raw : raw.slice(0, queryIndex)
  if (target.pathname !== rawPath) {
    return null
  }
  if (!isRegisteredProductPath(target.pathname, product)) {
    return null
  }

  return `${target.pathname}${target.search}${target.hash}`
}

export function signedInRedirectPath(
  pathname: string,
  search: string,
  product: ProductModule,
  origin: string,
): string {
  if (pathname === '/login' || pathname === '/register') {
    return safeNextPathForOrigin(search, product, origin) ?? product.homePath
  }
  return product.homePath
}

export function safeSignedInRedirect(
  pathname: string,
  search: string,
  product: ProductModule,
): string {
  return signedInRedirectPath(
    pathname,
    search,
    product,
    window.location.origin,
  )
}

export function loginPathFor(location: {
  pathname: string
  search: string
  hash: string
}): string {
  const next = `${location.pathname}${location.search}${location.hash}`
  return `/login?${new URLSearchParams({ next }).toString()}`
}
