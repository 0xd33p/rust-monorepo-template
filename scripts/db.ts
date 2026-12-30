import { readFile } from 'node:fs/promises'
import { runCommand } from './command-runner'
import { commandLine } from './command-specs'
import { errorMessage } from './errors'
import { probeSqlx } from './probes'
import { repoPaths, repoRoot } from './repo'
import { parseDbTask, runDatabaseTask } from './sqlx'

async function readBackendEnv(envPath: string): Promise<string | null> {
  try {
    return await readFile(envPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

async function main(): Promise<number> {
  const task = parseDbTask(process.argv[2])
  const paths = repoPaths(repoRoot)
  await runDatabaseTask(task, {
    root: repoRoot,
    processEnv: process.env,
    envContent: await readBackendEnv(paths.envFile),
    probeSqlx: () => probeSqlx(repoRoot),
    runCommand,
    onCommand: (spec) => console.log(`> ${commandLine(spec)}`),
  })
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
