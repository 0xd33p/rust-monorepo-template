import type { Probe, ToolCheck } from './tools'

export interface OptionalToolInput {
  sqlx: Probe
  cargoWatch: Probe
  chromium: Probe
}

function probeDetail(probe: Probe, label: string): string {
  if (!probe.available) {
    return probe.error?.trim() || `${label} not found`
  }
  return probe.version ? `${label} ${probe.version}` : `${label} available`
}

function optionalCheck(
  name: string,
  probe: Probe,
  label: string,
  install: string,
): ToolCheck {
  if (probe.available) {
    return {
      name,
      ok: true,
      detail: probeDetail(probe, label),
    }
  }
  return {
    name,
    ok: false,
    detail: `${label} not installed (optional)`,
    remedy: `Install: ${install}`,
  }
}

export function evaluateOptionalTools(input: OptionalToolInput): ToolCheck[] {
  return [
    optionalCheck(
      'sqlx-cli',
      input.sqlx,
      'sqlx',
      'cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls',
    ),
    optionalCheck(
      'Playwright Chromium',
      input.chromium,
      'chromium',
      'bunx playwright install chromium',
    ),
    optionalCheck(
      'cargo-watch',
      input.cargoWatch,
      'cargo watch',
      'cargo install cargo-watch --locked',
    ),
  ]
}
