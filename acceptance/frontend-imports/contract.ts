import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { readFrontendAliases } from './aliases'
import { parseImportSpecifiers } from './imports'
import { resolveFrontendImport } from './resolution'

export type ViolationKind =
  | 'product-internal'
  | 'primitive-dependency'
  | 'unresolved'
  | 'non-literal'

export interface ImportViolation {
  file: string
  specifier: string | null
  kind: ViolationKind
  message: string
}

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path))
      continue
    }
    if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) {
      continue
    }
    if (/\.test\.(ts|tsx)$/.test(entry.name)) {
      continue
    }
    files.push(path)
  }
  return files.sort()
}

function isWithin(path: string, dir: string): boolean {
  return path === dir || path.startsWith(`${dir}${sep}`)
}

export function checkFrontendImports(frontendDir: string): ImportViolation[] {
  const aliases = readFrontendAliases(frontendDir)
  const sourceDir = resolve(frontendDir, 'src')
  const productDir = resolve(sourceDir, 'product')
  const productEntry = resolve(productDir, 'index.ts')
  const uiDir = resolve(sourceDir, 'components/ui')
  const hooksDir = resolve(sourceDir, 'hooks')
  const utilsFile = resolve(sourceDir, 'lib/utils.ts')
  const violations: ImportViolation[] = []
  for (const file of sourceFiles(sourceDir)) {
    const resolvedFile = resolve(file)
    if (isWithin(resolvedFile, productDir)) {
      continue
    }
    const relativeFile = relative(frontendDir, file).split(sep).join('/')
    const primitive = isWithin(resolvedFile, uiDir)
    for (const parsed of parseImportSpecifiers(
      readFileSync(file, 'utf8'),
    )) {
      if (parsed.specifier === null) {
        violations.push({
          file: relativeFile,
          specifier: null,
          kind: 'non-literal',
          message: `${relativeFile} has a non-literal ${parsed.kind} import`,
        })
        continue
      }
      const specifier = parsed.specifier
      const resolved = resolveFrontendImport(
        specifier,
        resolvedFile,
        frontendDir,
        aliases,
      )
      if (resolved.kind === 'unresolved') {
        violations.push({
          file: relativeFile,
          specifier,
          kind: 'unresolved',
          message: `${relativeFile} imports unresolved module "${specifier}"`,
        })
        continue
      }
      if (resolved.kind === 'external') {
        continue
      }
      const productInternal =
        isWithin(resolved.path, productDir) && resolved.path !== productEntry
      if (productInternal) {
        violations.push({
          file: relativeFile,
          specifier,
          kind: 'product-internal',
          message: `${relativeFile} imports product internal "${specifier}"; template code may import only src/product/index.ts and src/productContext.ts`,
        })
      }
      if (
        primitive &&
        !productInternal &&
        !(
          isWithin(resolved.path, uiDir) ||
          isWithin(resolved.path, hooksDir) ||
          resolved.path === utilsFile
        )
      ) {
        violations.push({
          file: relativeFile,
          specifier,
          kind: 'primitive-dependency',
          message: `${relativeFile} imports "${specifier}"; shadcn primitives may import only utilities, hooks, other primitives, and packages`,
        })
      }
    }
  }
  return violations
}
