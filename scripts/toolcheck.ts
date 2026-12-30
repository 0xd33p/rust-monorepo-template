import { evaluateOptionalTools } from './optional-tools'
import { collectRequiredProbes, probeCargoWatch, probeSqlx } from './probes'
import {
  evaluateRequiredTools,
  type Probe,
  type ToolCheck,
  type ToolEvaluation,
} from './tools'

export function checkRequiredTools(root: string): ToolEvaluation {
  return evaluateRequiredTools(collectRequiredProbes(root))
}

export function checkOptionalTools(
  root: string,
  chromium: Probe,
): ToolCheck[] {
  return evaluateOptionalTools({
    sqlx: probeSqlx(root),
    cargoWatch: probeCargoWatch(root),
    chromium,
  })
}

export function printToolChecks(checks: ToolCheck[]): void {
  for (const check of checks) {
    const mark = check.ok ? '✓' : '✗'
    console.log(`${mark} ${check.name}: ${check.detail}`)
    if (!check.ok && check.remedy) {
      console.log(`  Fix: ${check.remedy}`)
    }
  }
}

export function printOptionalChecks(checks: ToolCheck[]): void {
  for (const check of checks) {
    if (check.ok) {
      console.log(`✓ ${check.name}: ${check.detail}`)
    } else {
      console.log(`- ${check.name}: ${check.detail}. ${check.remedy ?? ''}`.trim())
    }
  }
}
