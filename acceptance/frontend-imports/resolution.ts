import { existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { matchAlias, type AliasRule } from './aliases'

export type ResolvedImport =
  | { kind: 'external' }
  | { kind: 'local'; path: string }
  | { kind: 'unresolved'; candidate: string }

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile()
}

function isDirectory(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory()
}

function resolveExistingFile(candidate: string): string | undefined {
  const normalized = resolve(candidate)
  for (const file of [
    normalized,
    `${normalized}.ts`,
    `${normalized}.tsx`,
    `${normalized}.js`,
    `${normalized}.jsx`,
    `${normalized}.json`,
  ]) {
    if (isFile(file)) {
      return file
    }
  }
  if (isDirectory(normalized)) {
    for (const name of ['index.ts', 'index.tsx', 'index.js', 'index.jsx']) {
      const file = join(normalized, name)
      if (isFile(file)) {
        return file
      }
    }
  }
  return undefined
}

export function resolveFrontendImport(
  specifier: string,
  fromFile: string,
  frontendDir: string,
  aliases: AliasRule[],
): ResolvedImport {
  let candidate: string | undefined
  if (specifier.startsWith('.')) {
    candidate = resolve(dirname(fromFile), specifier)
  } else if (specifier.startsWith('/')) {
    candidate = resolve(frontendDir, `.${specifier}`)
  } else {
    candidate = matchAlias(specifier, aliases)
  }
  if (candidate === undefined) {
    return { kind: 'external' }
  }
  const path = resolveExistingFile(candidate)
  if (path === undefined) {
    return { kind: 'unresolved', candidate }
  }
  return { kind: 'local', path }
}
