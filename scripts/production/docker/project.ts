import { assertProjectAbsent } from '../../benchmark/docker-project'
import type { CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import { errorMessage } from '../../errors'

export async function assertProductionProjectAbsent(
  projectName: string,
  root: string,
  env: NodeJS.ProcessEnv,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
): Promise<void> {
  try {
    await assertProjectAbsent(projectName, root, env, runCommand)
  } catch (error) {
    const message = errorMessage(error)
      .replaceAll('benchmark project', 'production smoke project')
      .replaceAll('bun run benchmark', 'bun run production')
    throw new Error(message, { cause: error })
  }
}
