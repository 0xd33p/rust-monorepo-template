import { runCommand } from './command-runner'
import { commandLine } from './command-specs'
import { runAdopt } from './adopt/command'
import { formatAdoptOutput } from './adopt/report'
import { errorMessage } from './errors'
import { repoRoot } from './repo'

async function main(): Promise<number> {
  console.log('Adopting downstream product...')
  const result = await runAdopt({
    root: repoRoot,
    argv: process.argv.slice(2),
    processEnv: process.env,
    runCommand,
    onStep: (spec) => console.log(`> ${commandLine(spec)}`),
  })
  console.log(formatAdoptOutput(result))
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
