type Cleanup = () => Promise<void> | void

const cleanups = new Set<Cleanup>()

export function registerCleanup(cleanup: Cleanup): () => void {
  cleanups.add(cleanup)
  return () => cleanups.delete(cleanup)
}

export async function runCleanups(): Promise<void> {
  for (const cleanup of [...cleanups].reverse()) {
    cleanups.delete(cleanup)
    try {
      await cleanup()
    } catch (error) {
      console.error(
        `WARN cleanup failed: ${error instanceof Error ? error.message : error}`,
      )
    }
  }
}
