import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface FeatureWorkspace {
  modSource: string
  permissionSource: string
  databaseOperationSource: string
  testMainSource: string
  frontendIndexSource: string
  acceptanceConfigSource: string | null
}

export const requiredFeatureFiles = {
  modSource: 'backend/src/product/mod.rs',
  permissionSource: 'backend/src/product/permission.rs',
  databaseOperationSource: 'backend/src/product/database_operation.rs',
  testMainSource: 'backend/tests/product/main.rs',
  frontendIndexSource: 'frontend/src/product/index.ts',
} as const

async function readRequired(root: string, path: string): Promise<string> {
  try {
    return await readFile(join(root, path), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        `Missing product file ${path}. Run bun run feature:new from a repository with the product module present.`,
      )
    }
    throw error
  }
}

export async function readFeatureWorkspace(
  root: string,
): Promise<FeatureWorkspace> {
  const [modSource, permissionSource, databaseOperationSource, testMainSource, frontendIndexSource] =
    await Promise.all([
      readRequired(root, requiredFeatureFiles.modSource),
      readRequired(root, requiredFeatureFiles.permissionSource),
      readRequired(root, requiredFeatureFiles.databaseOperationSource),
      readRequired(root, requiredFeatureFiles.testMainSource),
      readRequired(root, requiredFeatureFiles.frontendIndexSource),
    ])
  const acceptanceConfigPath = join(root, 'acceptance', 'product', 'config.ts')
  const acceptanceConfigSource = existsSync(acceptanceConfigPath)
    ? await readFile(acceptanceConfigPath, 'utf8')
    : null
  return {
    modSource,
    permissionSource,
    databaseOperationSource,
    testMainSource,
    frontendIndexSource,
    acceptanceConfigSource,
  }
}
