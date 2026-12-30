import { runCommand } from './command-runner'
import { runChecks } from './check/command'
import { parseCheckMode } from './check/specs'
import { readEnvFile } from './env'
import { errorMessage } from './errors'
import { probeSqlx } from './probes'
import { repoPaths, repoRoot } from './repo'

async function main(): Promise<number> {
  const mode = parseCheckMode(process.argv[2])
  const paths = repoPaths(repoRoot)
  console.log(
    mode === 'fast' ? 'Running fast checks...' : 'Running full checks...',
  )
  await runChecks({
    mode,
    root: repoRoot,
    processEnv: process.env,
    envContent: await readEnvFile(paths.envFile),
    probeSqlx: () => probeSqlx(repoRoot),
    runCommand,
    log: (line) => console.log(line),
  })
  console.log(mode === 'fast' ? 'Fast checks passed.' : 'Full checks passed.')
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
