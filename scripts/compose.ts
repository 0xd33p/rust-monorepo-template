import { runCommand } from './command'
import { commandLine, composeUpCommand } from './commands'
import { isDockerPermissionError } from './tools'

export function composeFailure(detail: string, output: string): string {
  if (isDockerPermissionError(output)) {
    return `${detail}\nDocker permission denied for the current user. Add your user to the docker group: sudo usermod -aG docker $USER, then sign out and back in. Once your user is in the group, you can run the command in that group without signing out, for example: sg docker -c 'bun run setup'.${output ? `\n${output}` : ''}`
  }
  return `${detail}${output ? `\n${output}` : ''}`
}

export async function startCompose(
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const spec = composeUpCommand(root)
  const result = await runCommand(spec, env)
  if (result.status !== 0) {
    const output = (result.stderr.trim() || result.stdout.trim())
      .split('\n')
      .slice(-20)
      .join('\n')
    throw new Error(
      composeFailure(
        `${commandLine(spec)} failed with code ${result.status}`,
        output,
      ),
    )
  }
}
