import { rm } from 'node:fs/promises'
import { errorMessage } from '../errors'
import type { RegisterCleanup } from './types'

export interface ProductionFinalizer {
  setActiveCleanup: (cleanup: () => Promise<void>) => void
  runActiveCleanup: () => Promise<void>
  finalize: () => Promise<void>
  unregister: () => void
}

export function createProductionFinalizer(
  tempDir: string,
  registerCleanup: RegisterCleanup,
): ProductionFinalizer {
  let tempRemoved = false
  let activeCleanup: (() => Promise<void>) | null = null
  let finalizing: Promise<void> | null = null
  const removeTempDir = async () => {
    if (tempRemoved) {
      return
    }
    tempRemoved = true
    await rm(tempDir, { recursive: true, force: true })
  }
  const finalize = (): Promise<void> => {
    finalizing ??= (async () => {
      const errors: string[] = []
      const cleanup = activeCleanup
      activeCleanup = null
      if (cleanup) {
        try {
          await cleanup()
        } catch (error) {
          errors.push(errorMessage(error))
        }
      }
      try {
        await removeTempDir()
      } catch (error) {
        errors.push(`Could not remove ${tempDir}: ${errorMessage(error)}`)
      }
      if (errors.length > 0) {
        throw new Error(errors.join('\n'))
      }
    })()
    return finalizing
  }
  const unregister = registerCleanup(finalize)
  return {
    setActiveCleanup(cleanup) {
      activeCleanup = cleanup
    },
    async runActiveCleanup() {
      const cleanup = activeCleanup
      if (!cleanup) {
        return
      }
      await cleanup()
      if (activeCleanup === cleanup) {
        activeCleanup = null
      }
    },
    finalize,
    unregister,
  }
}
