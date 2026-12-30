import { expect, test } from 'bun:test'
import { collectMachineMetadata } from './metadata'

test('collectMachineMetadata records UTC time, hardware, memory, and tool versions', () => {
  const versions: Record<string, string | null> = {
    bun: '1.4.5',
    rustc: '1.94.0',
    docker: '29.1.0',
  }
  const metadata = collectMachineMetadata({
    now: () => new Date('2026-12-31T10:20:30.456Z'),
    readOs: () => ({
      platform: 'linux',
      kernel: '6.12.4',
      arch: 'x64',
      cpuModel: 'Example CPU 9000',
      cpuCores: 16,
      memoryBytes: 64 * 1024 ** 3,
    }),
    commandVersion: (command) => versions[command] ?? null,
  })
  expect(metadata).toEqual({
    recordedAt: '2026-12-31T10:20:30Z',
    platform: 'linux',
    kernel: '6.12.4',
    arch: 'x64',
    cpuModel: 'Example CPU 9000',
    cpuCores: 16,
    memoryGiB: 64,
    bunVersion: '1.4.5',
    rustVersion: '1.94.0',
    dockerVersion: '29.1.0',
  })
})

test('collectMachineMetadata rounds memory and falls back for missing versions', () => {
  const metadata = collectMachineMetadata({
    now: () => new Date('2026-12-31T10:20:30.000Z'),
    readOs: () => ({
      platform: 'darwin',
      kernel: '25.0.0',
      arch: 'arm64',
      cpuModel: 'Unknown CPU',
      cpuCores: 8,
      memoryBytes: Math.round(17.3 * 1024 ** 3),
    }),
    commandVersion: () => null,
  })
  expect(metadata.memoryGiB).toBe(17.3)
  expect(metadata.bunVersion).toBe('unknown')
  expect(metadata.rustVersion).toBe('unknown')
  expect(metadata.dockerVersion).toBe('unknown')
})
