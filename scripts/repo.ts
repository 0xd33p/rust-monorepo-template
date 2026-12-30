import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = fileURLToPath(new URL('..', import.meta.url)).replace(
  /\/$/,
  '',
)

export interface RepoPaths {
  root: string
  backendDir: string
  frontendDir: string
  envExample: string
  envFile: string
  cargoToml: string
  rustToolchain: string
  rootPackageJson: string
}

export function repoPaths(root = repoRoot): RepoPaths {
  return {
    root,
    backendDir: join(root, 'backend'),
    frontendDir: join(root, 'frontend'),
    envExample: join(root, 'backend', '.env.example'),
    envFile: join(root, 'backend', '.env'),
    cargoToml: join(root, 'backend', 'Cargo.toml'),
    rustToolchain: join(root, 'rust-toolchain.toml'),
    rootPackageJson: join(root, 'package.json'),
  }
}
