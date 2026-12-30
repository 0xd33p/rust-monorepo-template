import { existsSync } from 'node:fs'
import { requireSuccess, runCommand } from './command-runner'
import { installCommands } from './command-specs'
import { startCompose } from './compose'
import { ensureEnvFile } from './env'
import { errorMessage } from './errors'
import { repoPaths, repoRoot } from './repo'
import {
  checkOptionalTools,
  checkRequiredTools,
  printOptionalChecks,
  printToolChecks,
} from './toolcheck'
import type { Probe } from './tools'

async function probeChromium(): Promise<Probe> {
  try {
    const { chromium } = await import('playwright')
    const executable = chromium.executablePath()
    if (existsSync(executable)) {
      return { available: true }
    }
    return {
      available: false,
      error: `Chromium is not installed at ${executable}`,
    }
  } catch (error) {
    return { available: false, error: errorMessage(error) }
  }
}

async function main(): Promise<number> {
  const paths = repoPaths(repoRoot)
  console.log('Checking required tools...')
  const required = checkRequiredTools(repoRoot)
  printToolChecks(required.checks)
  if (!required.ok) {
    console.error(
      'Required tools are missing. Install the tools above and rerun bun run setup.',
    )
    return 1
  }

  console.log('\nInstalling dependencies...')
  for (const spec of installCommands(repoRoot)) {
    console.log(`> ${spec.name}: ${spec.command} ${spec.args.join(' ')}`)
    requireSuccess(spec, await runCommand(spec))
  }

  console.log('\nPreparing backend/.env...')
  const envResult = await ensureEnvFile(paths.envExample, paths.envFile)
  console.log(
    envResult === 'created'
      ? 'Created backend/.env from backend/.env.example.'
      : 'Kept existing backend/.env.',
  )

  console.log('\nStarting PostgreSQL and Mailpit...')
  await startCompose(repoRoot)
  console.log('PostgreSQL and Mailpit are healthy.')

  console.log('\nOptional tools:')
  printOptionalChecks(checkOptionalTools(repoRoot, await probeChromium()))

  console.log('\nSetup complete. Run bun run dev and open http://localhost:5173.')
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
