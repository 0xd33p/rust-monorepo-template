import { constants } from 'node:fs'
import { copyFile, readFile } from 'node:fs/promises'

export type EnvFileResult = 'created' | 'existing'

export async function ensureEnvFile(
  examplePath: string,
  envPath: string,
): Promise<EnvFileResult> {
  try {
    await copyFile(examplePath, envPath, constants.COPYFILE_EXCL)
    return 'created'
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST') {
      return 'existing'
    }
    if (code === 'ENOENT') {
      throw new Error(
        `Env example file not found at ${examplePath}; cannot create ${envPath}.`,
      )
    }
    throw error
  }
}

export async function readEnvFile(envPath: string): Promise<string | null> {
  try {
    return await readFile(envPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

export function parseEnvValue(content: string, key: string): string | null {
  for (const entry of content.split(/\r?\n/)) {
    const trimmed = entry.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }
    const separator = trimmed.indexOf('=')
    if (separator === -1) {
      continue
    }
    if (trimmed.slice(0, separator).trim() !== key) {
      continue
    }
    const raw = trimmed.slice(separator + 1).trim()
    if (
      (raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'"))
    ) {
      return raw.slice(1, -1)
    }
    return raw
  }
  return null
}
