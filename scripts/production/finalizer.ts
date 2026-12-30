import { rm } from 'node:fs/promises'
import { errorMessage } from '../errors'
import type { RegisterCleanup } from './types'

export interface ProductionFinalizer {
  setActiveCleanup: (cleanup: () => Promise<void>) => void
  takeActiveCleanup: () => (() => Promise<void>) | null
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
    takeActiveCleanup() {
      const cleanup = activeCleanup
      activeCleanup = null
      return cleanup
    },
    finalize,
    unregister,
  }
}
