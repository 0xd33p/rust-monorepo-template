import { spawnSync } from 'node:child_process'
import { availableParallelism, cpus, platform, release, totalmem, arch } from 'node:os'
import { extractVersion } from '../versions'
import type { MachineMetadata } from './types'

export interface OsSnapshot {
  platform: string
  kernel: string
  arch: string
  cpuModel: string
  cpuCores: number
  memoryBytes: number
}

export interface MachineMetadataOptions {
  now?: () => Date
  readOs?: () => OsSnapshot
  commandVersion?: (command: string, args: string[]) => string | null
}

function defaultCommandVersion(
  command: string,
  args: string[],
): string | null {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 10_000,
  })
  if (result.error || result.status !== 0) {
    return null
  }
  return extractVersion(`${result.stdout ?? ''}\n${result.stderr ?? ''}`)
}

function defaultReadOs(): OsSnapshot {
  return {
    platform: platform(),
    kernel: release(),
    arch: arch(),
    cpuModel: cpus()[0]?.model ?? 'unknown',
    cpuCores: availableParallelism(),
    memoryBytes: totalmem(),
  }
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function collectMachineMetadata(
  options: MachineMetadataOptions = {},
): MachineMetadata {
  const now = options.now ?? (() => new Date())
  const readOs = options.readOs ?? defaultReadOs
  const commandVersion = options.commandVersion ?? defaultCommandVersion
  const osInfo = readOs()
  return {
    recordedAt: isoSeconds(now()),
    platform: osInfo.platform,
    kernel: osInfo.kernel,
    arch: osInfo.arch,
    cpuModel: osInfo.cpuModel,
    cpuCores: osInfo.cpuCores,
    memoryGiB: Math.round((osInfo.memoryBytes / 1024 ** 3) * 10) / 10,
    bunVersion: commandVersion('bun', ['--version']) ?? 'unknown',
    rustVersion: commandVersion('rustc', ['--version']) ?? 'unknown',
    dockerVersion: commandVersion('docker', ['--version']) ?? 'unknown',
  }
}
