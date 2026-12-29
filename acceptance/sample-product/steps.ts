export async function runStep<T>(
  name: string,
  action: () => Promise<T> | T,
): Promise<T> {
  try {
    return await action()
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    if (detail.startsWith('Sample product check failed at step "')) {
      throw error
    }
    throw new Error(`Sample product check failed at step "${name}": ${detail}`, {
      cause: error,
    })
  }
}
