import { probeDetail, type Probe, type ToolCheck } from './tools'

export interface OptionalToolInput {
  sqlx: Probe
  cargoWatch: Probe
  chromium: Probe
}

export const sqlxInstallCommand =
  'cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls'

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
    optionalCheck('sqlx-cli', input.sqlx, 'sqlx', sqlxInstallCommand),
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
