import { runCommand } from './command-runner'
import { commandLine } from './command-specs'
import { readEnvFile } from './env'
import { errorMessage } from './errors'
import { runInit } from './init/command'
import { formatInitOutput } from './init/report'
import { probeSqlx } from './probes'
import { repoPaths, repoRoot } from './repo'

async function main(): Promise<number> {
  const paths = repoPaths(repoRoot)
  console.log('Initializing starter product...')
  const result = await runInit({
    root: repoRoot,
    argv: process.argv.slice(2),
    processEnv: process.env,
    envContent: await readEnvFile(paths.envFile),
    probeSqlx: () => probeSqlx(repoRoot),
    runCommand,
    onCommand: (spec) => console.log(`> ${commandLine(spec)}`),
  })
  console.log(formatInitOutput(result))
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
