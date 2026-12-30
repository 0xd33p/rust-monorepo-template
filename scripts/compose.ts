import { outputTail, runCommand } from './command-runner'
import { commandLine, composeUpCommand } from './command-specs'
import { dockerPermissionRemedy, isDockerPermissionError } from './tools'

export function composeFailure(detail: string, output: string): string {
  if (isDockerPermissionError(output)) {
    return `${detail}\n${dockerPermissionRemedy}${output ? `\n${output}` : ''}`
  }
  return `${detail}${output ? `\n${output}` : ''}`
}

export async function startCompose(root: string): Promise<void> {
  const spec = composeUpCommand(root)
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      composeFailure(
        `${commandLine(spec)} failed with code ${result.status}`,
        outputTail(result),
      ),
    )
  }
}
