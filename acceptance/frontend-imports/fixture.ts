import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ImportViolation } from './contract'

const defaultConfig: Record<string, string> = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: { paths: { '@/*': ['./src/*'] } },
  }),
  'vite.config.ts': `export default {
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
}
`,
}

export async function withFixture(
  files: Record<string, string>,
  run: (root: string) => void,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'frontend-imports-'))
  try {
    for (const [path, content] of Object.entries({
      ...defaultConfig,
      ...files,
    })) {
      const target = join(root, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content)
    }
    run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

export function summary(violations: ImportViolation[]) {
  return violations.map(({ file, kind, specifier }) => ({
    file,
    kind,
    specifier,
  }))
}
