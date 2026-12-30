import type { BenchmarkResult, InnerLoopResult, OnboardingResult } from './types'

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    throw new Error(`Invalid duration ${ms}`)
  }
  if (ms < 1_000) {
    return `${Math.round(ms)}ms`
  }
  if (ms < 60_000) {
    return `${(ms / 1_000).toFixed(2)}s`
  }
  const minutes = Math.floor(ms / 60_000)
  const seconds = (ms % 60_000) / 1_000
  return `${minutes}m ${seconds.toFixed(1)}s`
}

function formatInnerLoop(result: InnerLoopResult): string[] {
  const lines = ['Inner loop (warm):']
  lines.push(`  bun run check:fast total: ${formatDuration(result.totalMs)}`)
  if (result.warmupMs !== null) {
    lines.push(`  warm-up bun run check:fast: ${formatDuration(result.warmupMs)}`)
  }
  for (const step of result.steps) {
    lines.push(`  ${step.name}: ${formatDuration(step.ms)}`)
  }
  lines.push(
    `  frontend unit test duration: ${formatDuration(result.frontendUnitTestsMs)}`,
  )
  return lines
}

function formatOnboarding(result: OnboardingResult): string[] {
  const lines = [
    'Onboarding (temporary copy, setup + migrate + dev readiness):',
    `  setup (bun run setup): ${formatDuration(result.setupMs)}`,
    `  migrate (bun run db:migrate): ${formatDuration(result.migrateMs)}`,
    `  dev readiness (/api/health + frontend): ${formatDuration(result.devReadyMs)}`,
    `  setup to running product: ${formatDuration(result.totalMs)}`,
    `  ports: backend ${result.ports.backend}, frontend ${result.ports.frontend}, postgres ${result.ports.postgres}, mailpit smtp ${result.ports.mailpitSmtp}, mailpit http ${result.ports.mailpitHttp}`,
    '  conditions:',
  ]
  for (const condition of result.conditions) {
    lines.push(`    - ${condition}`)
  }
  return lines
}

export function formatBenchmark(result: BenchmarkResult): string {
  const { metadata } = result
  const lines = [
    `Benchmark recorded ${metadata.recordedAt}`,
    `Machine: ${metadata.platform} ${metadata.kernel} ${metadata.arch}, ${metadata.cpuModel}, ${metadata.cpuCores} cores, ${metadata.memoryGiB.toFixed(1)} GiB RAM`,
    `Versions: bun ${metadata.bunVersion}, rustc ${metadata.rustVersion}, Docker ${metadata.dockerVersion}`,
    '',
  ]
  lines.push(
    ...(result.innerLoop
      ? formatInnerLoop(result.innerLoop)
      : ['Inner loop: not measured']),
  )
  lines.push('')
  lines.push(
    ...(result.onboarding
      ? formatOnboarding(result.onboarding)
      : ['Onboarding: not measured']),
  )
  return lines.join('\n')
}
