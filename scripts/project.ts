import { readFileSync } from 'node:fs'
import { repoPaths } from './repo'

export interface ProjectPins {
  bun: string | null
  rustVersion: string | null
  rustComponents: string[]
}

export function parseBunPin(packageManager: unknown): string | null {
  if (typeof packageManager !== 'string') {
    return null
  }
  const match = packageManager.match(/^bun@(\d+\.\d+\.\d+)/)
  return match ? match[1] : null
}

export function parseRustVersion(cargoToml: string): string | null {
  const match = cargoToml.match(
    /^\s*rust-version\s*=\s*"(\d+\.\d+(?:\.\d+)?)"/m,
  )
  return match ? match[1] : null
}

export interface RustToolchain {
  channel: string | null
  components: string[]
}

export function parseRustToolchain(toolchainToml: string): RustToolchain {
  const channelMatch = toolchainToml.match(/^\s*channel\s*=\s*"([^"]+)"/m)
  const componentsMatch = toolchainToml.match(
    /^\s*components\s*=\s*\[([^\]]*)\]/m,
  )
  const components = componentsMatch
    ? [...componentsMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1])
    : []
  return {
    channel: channelMatch ? channelMatch[1] : null,
    components,
  }
}

export function readProjectPins(root: string): ProjectPins {
  const paths = repoPaths(root)
  const manifest = JSON.parse(
    readFileSync(paths.rootPackageJson, 'utf8'),
  ) as { packageManager?: unknown }
  const toolchain = parseRustToolchain(
    readFileSync(paths.rustToolchain, 'utf8'),
  )
  return {
    bun: parseBunPin(manifest.packageManager),
    rustVersion: parseRustVersion(readFileSync(paths.cargoToml, 'utf8')),
    rustComponents:
      toolchain.components.length > 0
        ? toolchain.components
        : ['clippy', 'rustfmt'],
  }
}
