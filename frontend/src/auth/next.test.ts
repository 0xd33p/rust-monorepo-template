import { expect, test } from 'bun:test'
import {
  defineProductModule,
  type ProductModule,
  type ProductModuleInput,
  type ProductRouteDefinition,
} from '../routing'
import { safeNextPathForOrigin, signedInRedirectPath } from './next'

const origin = 'http://localhost:5173'

function route(path: string): ProductRouteDefinition {
  return { path, label: 'Sample', component: () => null }
}

function productModule(
  overrides: Partial<ProductModuleInput> = {},
): ProductModule {
  return defineProductModule({
    name: 'Sample',
    pageTitle: 'Sample',
    logo: '/logo.svg',
    homePath: '/sample',
    permissionLabels: { 'sample:read': 'Read sample' },
    authCopy: {
      loginDescription: 'Sign in to continue.',
      registerDescription: 'Register to start.',
    },
    routes: [route('/sample')],
    ...overrides,
  })
}

function productWith(path = '/sample'): ProductModule {
  return productModule({ homePath: path, routes: [route(path)] })
}

test('next accepts only registered internal product paths', () => {
  const product = productWith()

  expect(
    safeNextPathForOrigin(
      '?next=%2Fsample%3Ffrom%3Dguard%23section',
      product,
      origin,
    ),
  ).toBe('/sample?from=guard#section')
  expect(safeNextPathForOrigin('?next=%2Fsample', product, origin)).toBe(
    '/sample',
  )

  for (const next of [
    'https://evil.example/steal',
    '//evil.example/steal',
    '/\\evil.example/steal',
    '/admin',
    '/admin/roles',
    '/login',
    '/register',
    '/setup',
    '/reset-password',
    '/verify-email',
    '/unknown',
    '/sample/missing',
    '/unknown/../sample',
    '/%2e%2e/sample',
    '/sample/../admin',
    '/sample\n',
    'sample',
    '',
  ]) {
    const search = new URLSearchParams({ next }).toString()
    expect(
      safeNextPathForOrigin(`?${search}`, product, origin),
    ).toBeNull()
  }
  expect(safeNextPathForOrigin('', product, origin)).toBeNull()
})

test('signed-in redirects use home path except auth handoff next', () => {
  const product = productModule({
    homePath: '/dashboard',
    routes: [route('/dashboard'), route('/sample')],
  })

  expect(
    signedInRedirectPath('/', '?next=%2Fsample', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/setup', '?next=%2Fsample', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/login', '?next=%2Fsample', product, origin),
  ).toBe('/sample')
  expect(
    signedInRedirectPath(
      '/register',
      '?next=%2Fsample%3Ffrom%3Dguard',
      product,
      origin,
    ),
  ).toBe('/sample?from=guard')
  expect(
    signedInRedirectPath('/login', '?next=%2Fmissing', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath(
      '/login',
      '?next=https%3A%2F%2Fevil.example',
      product,
      origin,
    ),
  ).toBe('/dashboard')
})
