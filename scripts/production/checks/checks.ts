import { errorMessage } from '../../errors'

export interface NamedCheck {
  name: string
  run: () => Promise<string | void>
}

export interface CheckRunResult {
  name: string
  evidence: string
}

export async function runNamedChecks(
  checks: NamedCheck[],
  log: (line: string) => void,
): Promise<CheckRunResult[]> {
  const results: CheckRunResult[] = []
  for (const check of checks) {
    let value: string | void
    try {
      value = await check.run()
    } catch (error) {
      throw new Error(`Check "${check.name}" failed: ${errorMessage(error)}`, {
        cause: error,
      })
    }
    const evidence =
      typeof value === 'string' && value.trim().length > 0
        ? value.trim()
        : 'ok'
    log(`[production] ok ${check.name}: ${evidence}`)
    results.push({ name: check.name, evidence })
  }
  return results
}

export async function runStep<T>(
  step: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw new Error(
      `Production smoke step "${step}" failed:\n${errorMessage(error)}`,
      { cause: error },
    )
  }
}

export function assertNoProblems(problems: string[]): void {
  if (problems.length > 0) {
    throw new Error(problems.join('; '))
  }
}
