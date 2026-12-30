import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { errorMessage } from '../errors'
import {
  productPermissionMigrationDescription,
  productPermissionMigrationSql,
  productRoutesSource,
} from './backend'
import {
  registerBackendDatabaseOperation,
  registerBackendModule,
  registerBackendPermission,
  registerBackendTestMain,
} from './feature-backend'
import {
  registerAcceptanceConfig,
  registerFrontendFeature,
} from './feature-frontend'
import { productFeatureTestSource } from './feature-test'
import {
  requiredFeatureFiles,
  type FeatureWorkspace,
} from './feature-workspace'
import { productPageSource } from './frontend'
import { isMigrationPath, migrationRelativePath } from './migrations'
import { isProductOwnedPath } from './paths'
import { productIdentifiers, type ProductSpec } from './spec'

export interface FeatureChange {
  status: 'A' | 'M'
  path: string
  content: string
}

export function buildFeatureChanges(
  workspace: FeatureWorkspace,
  spec: ProductSpec,
  migrationVersion: string,
): FeatureChange[] {
  const identifiers = productIdentifiers(spec)
  const changes: FeatureChange[] = [
    {
      status: 'A',
      path: `backend/src/product/${identifiers.moduleFile}`,
      content: productRoutesSource(spec),
    },
    {
      status: 'A',
      path: `backend/tests/product/feature_${spec.slug}.rs`,
      content: productFeatureTestSource(spec),
    },
    {
      status: 'A',
      path: migrationRelativePath(
        migrationVersion,
        productPermissionMigrationDescription(spec),
      ),
      content: productPermissionMigrationSql(spec),
    },
    {
      status: 'A',
      path: `frontend/src/product/${identifiers.pageFile}`,
      content: productPageSource(spec),
    },
    {
      status: 'M',
      path: requiredFeatureFiles.modSource,
      content: registerBackendModule(workspace.modSource, spec),
    },
    {
      status: 'M',
      path: requiredFeatureFiles.permissionSource,
      content: registerBackendPermission(workspace.permissionSource, spec),
    },
    {
      status: 'M',
      path: requiredFeatureFiles.databaseOperationSource,
      content: registerBackendDatabaseOperation(
        workspace.databaseOperationSource,
        spec,
      ),
    },
    {
      status: 'M',
      path: requiredFeatureFiles.testMainSource,
      content: registerBackendTestMain(workspace.testMainSource, spec),
    },
    {
      status: 'M',
      path: requiredFeatureFiles.frontendIndexSource,
      content: registerFrontendFeature(workspace.frontendIndexSource, spec),
    },
  ]
  if (workspace.acceptanceConfigSource !== null) {
    changes.push({
      status: 'M',
      path: 'acceptance/product/config.ts',
      content: registerAcceptanceConfig(workspace.acceptanceConfigSource, spec),
    })
  }
  return changes.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  )
}

export function assertFeatureChanges(changes: FeatureChange[]): void {
  const violations = changes
    .filter(
      (change) =>
        !isProductOwnedPath(change.path) &&
        !(isMigrationPath(change.path) && change.status === 'A'),
    )
    .map((change) => `${change.status} ${change.path}`)
  if (violations.length > 0) {
    throw new Error(
      `Feature scaffold would change files outside product-owned areas:\n${violations.join('\n')}`,
    )
  }
}

export async function applyFeatureChanges(
  root: string,
  changes: FeatureChange[],
): Promise<void> {
  assertFeatureChanges(changes)
  for (const change of changes) {
    if (change.status === 'A' && existsSync(join(root, change.path))) {
      throw new Error(`Refusing to overwrite existing file ${change.path}`)
    }
  }
  try {
    for (const change of changes) {
      const target = join(root, change.path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, change.content)
    }
  } catch (error) {
    throw new Error(
      `${errorMessage(error)}\nSome feature files may already be changed and left in the worktree; inspect git status, fix the failure, or restore the worktree before retrying bun run feature:new.`,
      { cause: error },
    )
  }
}
