export type Cleanup = () => Promise<void> | void

export interface CleanupRegistry {
  register(cleanup: Cleanup): () => void
  runAll(): Promise<void>
}

export function createCleanupRegistry(
  reportError: (error: unknown) => void = () => undefined,
): CleanupRegistry {
  const entries = new Set<Cleanup>()
  return {
    register(cleanup) {
      entries.add(cleanup)
      return () => {
        entries.delete(cleanup)
      }
    },
    async runAll() {
      for (const cleanup of [...entries].reverse()) {
        entries.delete(cleanup)
        try {
          await cleanup()
        } catch (error) {
          reportError(error)
        }
      }
    },
  }
}
