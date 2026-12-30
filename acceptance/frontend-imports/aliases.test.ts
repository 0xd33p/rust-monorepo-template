import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from '../config'
import { readFrontendAliases } from './aliases'
import { withFixture } from './fixture'
import { resolveFrontendImport } from './resolution'

test('reads alias rules from the real tsconfig and vite config', () => {
  const frontendDir = join(repoRoot, 'frontend')
  const aliases = readFrontendAliases(frontendDir)
  expect(
    aliases.some((rule) => rule.kind === 'pattern' && rule.value === '@/*'),
  ).toBe(true)
  expect(
    aliases.some((rule) => rule.kind === 'prefix' && rule.value === '@'),
  ).toBe(true)
  const from = join(frontendDir, 'src', 'App.tsx')
  expect(resolveFrontendImport('@/product', from, frontendDir, aliases)).toEqual({
    kind: 'local',
    path: join(frontendDir, 'src', 'product', 'index.ts'),
  })
  expect(resolveFrontendImport('@/routing', from, frontendDir, aliases)).toEqual({
    kind: 'local',
    path: join(frontendDir, 'src', 'routing.ts'),
  })
  expect(resolveFrontendImport('cn', from, frontendDir, aliases)).toEqual({
    kind: 'external',
  })
  expect(
    resolveFrontendImport('@base-ui/react/button', from, frontendDir, aliases),
  ).toEqual({ kind: 'external' })
})

test('resolves tsconfig paths and vite array aliases without treating packages as aliases', async () => {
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
      'src/other.ts': 'export const other = 1\n',
      'src/product/index.ts': 'export const product = 1\n',
    },
    (root) => {
      const aliases = readFrontendAliases(root)
      const from = join(root, 'src', 'App.tsx')
      expect(resolveFrontendImport('~/product', from, root, aliases)).toEqual({
        kind: 'local',
        path: join(root, 'src', 'product', 'index.ts'),
      })
      expect(resolveFrontendImport('@/other', from, root, aliases)).toEqual({
        kind: 'local',
        path: join(root, 'src', 'other.ts'),
      })
      expect(resolveFrontendImport('~/missing', from, root, aliases)).toEqual({
        kind: 'unresolved',
        candidate: join(root, 'src', 'missing'),
      })
      expect(resolveFrontendImport('cn', from, root, aliases)).toEqual({
        kind: 'external',
      })
    },
  )
})
