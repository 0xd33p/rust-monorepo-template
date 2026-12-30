import { compareVersions, satisfiesMinimum } from './versions'

export interface Probe {
  available: boolean
  version?: string
  error?: string
}

export interface ToolCheck {
  name: string
  ok: boolean
  detail: string
  remedy?: string
}

export interface RequiredToolInput {
  bun: Probe
  rustc: Probe
  cargo: Probe
  rustComponents: Record<string, Probe>
  docker: Probe
  compose: Probe
  daemon: Probe
  expectedBun: string | null
  minimumRust: string | null
}

export interface ToolEvaluation {
  ok: boolean
  checks: ToolCheck[]
}

const bunInstallCommand = (version: string) =>
  `curl -fsSL https://bun.sh/install | bash -s "bun-v${version}"`

const rustupInstallCommand =
  "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"

export const dockerPermissionRemedy =
  "Docker permission denied for the current user. Add your user to the docker group: sudo usermod -aG docker $USER, then sign out and back in. Once your user is in the group, you can run the command in that group without signing out, for example: sg docker -c 'bun run setup'."

export function isDockerPermissionError(text: string): boolean {
  const lower = text.toLowerCase()
  return (
    lower.includes('permission denied') ||
    lower.includes('access denied') ||
    lower.includes('operation not permitted')
  )
}

function firstLine(text: string | undefined): string {
  return (text ?? '').split('\n').find((line) => line.trim())?.trim() ?? ''
}

export function probeDetail(probe: Probe, label: string): string {
  if (!probe.available) {
    return firstLine(probe.error) || `${label} not found`
  }
  return probe.version ? `${label} ${probe.version}` : `${label} available`
}

export function evaluateRequiredTools(
  input: RequiredToolInput,
): ToolEvaluation {
  const checks: ToolCheck[] = []
  const report = (
    name: string,
    ok: boolean,
    detail: string,
    remedy?: string,
  ) => {
    checks.push({ name, ok, detail, remedy: ok ? undefined : remedy })
  }

  if (!input.expectedBun) {
    report(
      'Bun',
      false,
      'packageManager pin missing from root package.json',
      'Add "packageManager": "bun@<version>" to root package.json',
    )
  } else if (!input.bun.available || !input.bun.version) {
    report(
      'Bun',
      false,
      probeDetail(input.bun, 'bun'),
      `Install Bun ${input.expectedBun}: ${bunInstallCommand(input.expectedBun)}, then open a new shell or add ~/.bun/bin to PATH`,
    )
  } else if (compareVersions(input.bun.version, input.expectedBun) !== 0) {
    report(
      'Bun',
      false,
      `bun ${input.bun.version} (required ${input.expectedBun})`,
      `Install Bun ${input.expectedBun}: ${bunInstallCommand(input.expectedBun)}`,
    )
  } else {
    report('Bun', true, `bun ${input.bun.version} (pinned)`)
  }

  if (!input.rustc.available) {
    report(
      'Rust',
      false,
      probeDetail(input.rustc, 'rustc'),
      `Install Rust with rustup: ${rustupInstallCommand}, then run: rustup toolchain install stable`,
    )
  } else if (!input.minimumRust) {
    report(
      'Rust',
      false,
      'rust-version missing from backend/Cargo.toml',
      'Set rust-version in backend/Cargo.toml',
    )
  } else if (!input.rustc.version) {
    report(
      'Rust',
      false,
      'rustc version could not be read',
      `Install the pinned Rust toolchain with rustup: rustup toolchain install stable`,
    )
  } else if (!satisfiesMinimum(input.rustc.version, input.minimumRust)) {
    report(
      'Rust',
      false,
      `rustc ${input.rustc.version} (required >= ${input.minimumRust})`,
      `Update Rust with rustup: rustup update stable (backend/Cargo.toml requires ${input.minimumRust} or newer)`,
    )
  } else {
    report(
      'Rust',
      true,
      `rustc ${input.rustc.version} (minimum ${input.minimumRust})`,
    )
  }

  if (!input.cargo.available) {
    report(
      'Cargo',
      false,
      probeDetail(input.cargo, 'cargo'),
      `Install Cargo with rustup: ${rustupInstallCommand}`,
    )
  } else {
    report('Cargo', true, probeDetail(input.cargo, 'cargo'))
    for (const [component, probe] of Object.entries(input.rustComponents)) {
      if (!probe.available) {
        report(
          `Rust component ${component}`,
          false,
          probeDetail(probe, component),
          `Install the ${component} component with rustup: rustup component add ${component}`,
        )
      } else {
        report(
          `Rust component ${component}`,
          true,
          probeDetail(probe, component),
        )
      }
    }
  }

  if (!input.docker.available) {
    report(
      'Docker',
      false,
      probeDetail(input.docker, 'docker'),
      'Install Docker Engine with the Compose plugin: https://docs.docker.com/engine/install/',
    )
  } else {
    report('Docker', true, probeDetail(input.docker, 'docker'))
    if (!input.compose.available) {
      report(
        'Docker Compose',
        false,
        probeDetail(input.compose, 'docker compose'),
        'Install the Docker Compose plugin: https://docs.docker.com/compose/install/linux/',
      )
    } else {
      report(
        'Docker Compose',
        true,
        probeDetail(input.compose, 'docker compose'),
      )
      if (!input.daemon.available) {
        const error = input.daemon.error ?? ''
        report(
          'Docker daemon',
          false,
          firstLine(error) || 'Docker daemon is not reachable',
          isDockerPermissionError(error)
            ? dockerPermissionRemedy
            : 'Start the Docker daemon (for example: sudo systemctl start docker) and rerun the command.',
        )
      } else {
        const detail = input.daemon.version
          ? `docker daemon ${input.daemon.version}`
          : 'docker daemon reachable'
        report('Docker daemon', true, detail)
      }
    }
  }

  return { ok: checks.every((check) => check.ok), checks }
}
