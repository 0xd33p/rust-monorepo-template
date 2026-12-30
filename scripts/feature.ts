import { errorMessage } from './errors'
import { runFeatureNew } from './feature/command'
import { formatFeatureOutput } from './feature/report'
import { repoRoot } from './repo'

async function main(): Promise<number> {
  const result = await runFeatureNew({
    root: repoRoot,
    argv: process.argv.slice(2),
  })
  console.log(formatFeatureOutput(result))
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
