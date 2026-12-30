import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from '../config'
import { readFrontendAliases } from './aliases'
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
  const root = await mkdtemp(join(tmpdir(), 'frontend-aliases-'))
  try {
    const files: Record<string, string> = {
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
    }
    for (const [path, content] of Object.entries(files)) {
      const target = join(root, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content)
    }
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
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
