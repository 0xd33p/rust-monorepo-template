import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from '../config'
import { checkFrontendImports } from './contract'
import { summary, withFixture } from './fixture'

test('frontend template imports satisfy ownership boundaries', () => {
  expect(checkFrontendImports(join(repoRoot, 'frontend'))).toEqual([])
})

test('template code may import only the product entry and product context', async () => {
  await withFixture(
    {
      'src/product/index.ts': `import Internal from './notes/Internal'
export const product = { Internal }
`,
      'src/product/notes/Internal.ts':
        'export default function Internal() { return null }\n',
      'src/product/notes/helper.ts': 'export const helper = 1\n',
      'src/productContext.ts': 'export const context = null\n',
      'src/App.ts': `import { product } from './product'
import { product as entry } from './product/index'
import { product as typedEntry } from './product/index.ts'
import { product as aliasEntry } from '@/product'
import { product as aliasIndex } from '@/product/index'
import { context } from './productContext'
import { context as aliasContext } from '@/productContext'
import Internal from './product/notes/Internal'
import { helper } from './product/notes/helper'
export const app = { product, entry, typedEntry, aliasEntry, aliasIndex, context, aliasContext, Internal, helper }
`,
    },
    (root) => {
      expect(summary(checkFrontendImports(root))).toEqual([
        {
          file: 'src/App.ts',
          kind: 'product-internal',
          specifier: './product/notes/Internal',
        },
        {
          file: 'src/App.ts',
          kind: 'product-internal',
          specifier: './product/notes/helper',
        },
      ])
    },
  )
})

test('product-owned files may import internals and template modules', async () => {
  await withFixture(
    {
      'src/routing.ts': 'export const routing = 1\n',
      'src/productContext.ts': 'export const context = null\n',
      'src/product/notes/Internal.ts': 'export const internal = 1\n',
      'src/product/index.ts': `import { routing } from '../routing'
import { internal } from './notes/Internal'
export const product = { routing, internal }
`,
      'src/product/notes/Page.tsx': `import { context } from '../../productContext'
import { internal } from './Internal'
export const page = { context, internal }
`,
    },
    (root) => {
      expect(checkFrontendImports(root)).toEqual([])
    },
  )
})

test('shadcn primitives import only utilities, hooks, other primitives, and packages', async () => {
  await withFixture(
    {
      'src/components/ui/input.tsx': 'export const Input = 1\n',
      'src/hooks/use-mobile.ts': 'export const useIsMobile = 1\n',
      'src/lib/utils.ts': 'export const cn = 1\n',
      'src/lib/other.ts': 'export const other = 1\n',
      'src/auth/auth-ui.ts': 'export const auth = 1\n',
      'src/admin/AdminApp.ts': 'export const admin = 1\n',
      'src/routing.ts': 'export const routing = 1\n',
      'src/product/index.ts': 'export const product = 1\n',
      'src/productContext.ts': 'export const context = null\n',
      'src/components/ui/button.tsx': `import * as React from 'react'
import { cn } from 'cn'
import { useIsMobile } from '@/hooks/use-mobile'
import { Input } from './input'
import { cn as utility } from '@/lib/utils'
import { auth } from '@/auth/auth-ui'
import { admin } from '@/admin/AdminApp'
import { routing } from '@/routing'
import { other } from '@/lib/other'
import { product } from '@/product'
import { context } from '@/productContext'
export const button = { React, cn, useIsMobile, Input, utility, auth, admin, routing, other, product, context }
`,
    },
    (root) => {
      expect(summary(checkFrontendImports(root))).toEqual([
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/auth/auth-ui',
        },
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/admin/AdminApp',
        },
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/routing',
        },
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/lib/other',
        },
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/product',
        },
        {
          file: 'src/components/ui/button.tsx',
          kind: 'primitive-dependency',
          specifier: '@/productContext',
        },
      ])
    },
  )
})

test('contract scans all import forms, ignores comments, and skips test files', async () => {
  await withFixture(
    {
      'src/product/index.ts': 'export const product = 1\n',
      'src/product/notes/internal.ts': 'export const internal = 1\n',
      'src/App.tsx': `// import { ignored } from './product/notes/commented'
/* export * from './product/notes/blocked' */
import { internal } from './product/notes/internal'
import './product/notes/internal'
export { internal } from './product/notes/internal'
export * from './product/notes/internal'
export * as namespace from './product/notes/internal'
export const view = <p>Don't panic</p>
const lazy = () => import('./product/notes/internal')
const loaded = require('./product/notes/internal')
export const app = { internal, lazy, loaded }
`,
      'src/App.test.ts': `import { internal } from './product/notes/internal'
export const test = internal
`,
    },
    (root) => {
      const violations = checkFrontendImports(root)
      const appViolations = violations.filter(
        (violation) => violation.file === 'src/App.tsx',
      )
      expect(appViolations).toHaveLength(7)
      expect(
        appViolations.every(
          (violation) =>
            violation.kind === 'product-internal' &&
            violation.specifier === './product/notes/internal',
        ),
      ).toBe(true)
      expect(
        violations.some((violation) => violation.file === 'src/App.test.ts'),
      ).toBe(false)
    },
  )
})

test('contract flags unresolved relative imports and non-literal dynamic imports', async () => {
  await withFixture(
    {
      'src/App.ts': `import { missing } from './missing'
const lazy = (path: string) => import(path)
export const app = { missing, lazy }
`,
    },
    (root) => {
      expect(summary(checkFrontendImports(root))).toEqual([
        {
          file: 'src/App.ts',
          kind: 'unresolved',
          specifier: './missing',
        },
        {
          file: 'src/App.ts',
          kind: 'non-literal',
          specifier: null,
        },
      ])
    },
  )
})

test('contract applies aliases from tsconfig and vite config when checking ownership', async () => {
  await withFixture(
    {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { paths: { '~/*': ['./src/*'] } },
      }),
      'vite.config.ts': `export default {
  resolve: {
    alias: [{ find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) }],
  },
}
`,
      'src/product/notes/internal.ts': 'export const internal = 1\n',
      'src/App.ts': `import { internal as first } from '~/product/notes/internal'
import { internal as second } from '@/product/notes/internal'
export const app = { first, second }
`,
    },
    (root) => {
      expect(summary(checkFrontendImports(root))).toEqual([
        {
          file: 'src/App.ts',
          kind: 'product-internal',
          specifier: '~/product/notes/internal',
        },
        {
          file: 'src/App.ts',
          kind: 'product-internal',
          specifier: '@/product/notes/internal',
        },
      ])
    },
  )
})
