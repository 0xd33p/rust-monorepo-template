import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { productPermissionMigrationDescription } from './backend'
import { productIdentifiers, type ProductSpec } from './spec'
import type { FeatureWorkspace } from './feature-workspace'

function routePaths(source: string): string[] {
  const paths: string[] = []
  const pattern = /\b(?:path|homePath):\s*(['"])([^'"]+)\1/g
  for (const match of source.matchAll(pattern)) {
    paths.push(match[2])
  }
  return paths
}

function containsQuoted(source: string, value: string): boolean {
  return source.includes(`'${value}'`) || source.includes(`"${value}"`)
}

function acceptanceEntry(
  source: string,
  pattern: RegExp,
  value: string,
): boolean {
  const match = source.match(pattern)
  return match !== null && containsQuoted(match[1], value)
}

export function findFeatureDuplicates(
  root: string,
  workspace: FeatureWorkspace,
  spec: ProductSpec,
  migrationNames: string[],
): string[] {
  const identifiers = productIdentifiers(spec)
  const violations: string[] = []
  if (workspace.permissionSource.includes(`"${spec.permissionCode}"`)) {
    violations.push(
      `permission ${spec.permissionCode} is already registered in backend/src/product/permission.rs`,
    )
  }
  if (workspace.frontendIndexSource.includes(`'${spec.permissionCode}'`)) {
    violations.push(
      `permission ${spec.permissionCode} is already labeled in frontend/src/product/index.ts`,
    )
  }
  if (
    new RegExp(`\\bmod ${spec.slug};`).test(workspace.modSource) ||
    existsSync(join(root, 'backend', 'src', 'product', `${spec.slug}.rs`))
  ) {
    violations.push(
      `backend module ${spec.slug} already exists in backend/src/product`,
    )
  }
  if (routePaths(workspace.frontendIndexSource).includes(spec.routePath)) {
    violations.push(
      `route ${spec.routePath} is already registered in frontend/src/product/index.ts`,
    )
  }
  if (existsSync(join(root, 'frontend', 'src', 'product', identifiers.pageFile))) {
    violations.push(
      `frontend page frontend/src/product/${identifiers.pageFile} already exists`,
    )
  }
  if (
    workspace.databaseOperationSource.includes(`"${identifiers.operationName}"`) ||
    new RegExp(`\\b${identifiers.operationVariant}\\b`).test(
      workspace.databaseOperationSource,
    )
  ) {
    violations.push(
      `database operation ${identifiers.operationName} is already registered in backend/src/product/database_operation.rs`,
    )
  }
  if (workspace.acceptanceConfigSource !== null) {
    if (
      acceptanceEntry(
        workspace.acceptanceConfigSource,
        /\brouteLabels:\s*\{([^}]*)\}/,
        spec.routePath,
      )
    ) {
      violations.push(
        `route ${spec.routePath} is already configured in acceptance/product/config.ts`,
      )
    }
    const permissionConfigured =
      acceptanceEntry(
        workspace.acceptanceConfigSource,
        /\bpermissionCodes:\s*\[([^\]]*)\]/,
        spec.permissionCode,
      ) ||
      acceptanceEntry(
        workspace.acceptanceConfigSource,
        /\bpermissionLabels:\s*\{([^}]*)\}/,
        spec.permissionCode,
      )
    if (permissionConfigured) {
      violations.push(
        `permission ${spec.permissionCode} is already configured in acceptance/product/config.ts`,
      )
    }
  }
  if (
    new RegExp(`\\bmod feature_${spec.slug};`).test(workspace.testMainSource) ||
    existsSync(
      join(root, 'backend', 'tests', 'product', `feature_${spec.slug}.rs`),
    )
  ) {
    violations.push(
      `backend test module feature_${spec.slug} already exists in backend/tests/product`,
    )
  }
  const migrationSuffix = `_${productPermissionMigrationDescription(spec)}.sql`
  if (migrationNames.some((name) => name.endsWith(migrationSuffix))) {
    violations.push(
      `migration ${migrationSuffix} already exists in backend/migrations`,
    )
  }
  return violations
}
