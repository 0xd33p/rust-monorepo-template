import { expect, test } from 'bun:test'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { checkFastSpec, measureInnerLoop } from './inner-loop'

const ok: CommandResult = { status: 0, stdout: '', stderr: '' }

function fakeInnerLoop(options: {
  durations: number[]
  failOnName?: string
  failOnCheckFastCall?: number
}) {
  const specs: CommandSpec[] = []
  const queue = [...options.durations]
  let clock = 0
  let checkFastCalls = 0
  const runCommand = async (spec: CommandSpec): Promise<CommandResult> => {
    specs.push(spec)
    const duration = queue.shift() ?? 0
    clock += duration
    if (spec.name === 'check:fast') {
      checkFastCalls += 1
      if (checkFastCalls === options.failOnCheckFastCall) {
        return { status: 2, stdout: '', stderr: 'check failed' }
      }
    }
    if (spec.name === options.failOnName) {
      return { status: 1, stdout: 'out', stderr: 'step failed' }
    }
    return ok
  }
  return { specs, runCommand, now: () => clock }
}

const stepDurations = [
  200,
  3_000,
  300,
  400,
  500,
]

test('measureInnerLoop warms up, times check:fast, and times each fast step', async () => {
  const fake = fakeInnerLoop({ durations: [700, 2_000, ...stepDurations] })
  const lines: string[] = []
  const result = await measureInnerLoop({
    root: '/tmp/example',
    processEnv: { PATH: '/usr/bin' },
    runCommand: fake.runCommand,
    now: fake.now,
    log: (line) => lines.push(line),
  })
  expect(fake.specs.map((spec) => spec.name)).toEqual([
    'check:fast',
    'check:fast',
    'backend format',
    'backend product tests',
    'frontend lint',
    'frontend typecheck',
    'frontend unit tests',
  ])
  expect(fake.specs[0]).toEqual({
    name: 'check:fast',
    command: 'bun',
    args: ['run', 'check:fast'],
    cwd: '/tmp/example',
    env: { PATH: '/usr/bin' },
  })
  expect(result).toEqual({
    warmupMs: 700,
    totalMs: 2_000,
    steps: [
      { name: 'backend format', ms: 200 },
      { name: 'backend product tests', ms: 3_000 },
      { name: 'frontend lint', ms: 300 },
      { name: 'frontend typecheck', ms: 400 },
      { name: 'frontend unit tests', ms: 500 },
    ],
    frontendUnitTestsMs: 500,
  })
  expect(lines).toContain('[benchmark] warming up bun run check:fast...')
  expect(lines).toContain('[benchmark] timing frontend unit tests...')
})

test('measureInnerLoop can skip warm-up', async () => {
  const fake = fakeInnerLoop({ durations: [2_000, ...stepDurations] })
  const result = await measureInnerLoop({
    root: '/tmp/example',
    processEnv: { PATH: '/usr/bin' },
    runCommand: fake.runCommand,
    now: fake.now,
    warmup: false,
  })
  expect(result.warmupMs).toBeNull()
  expect(result.totalMs).toBe(2_000)
  expect(fake.specs.map((spec) => spec.name)).not.toContain('warm-up')
  expect(fake.specs).toHaveLength(6)
})

test('measureInnerLoop fails naming the step when a step command fails', async () => {
  const fake = fakeInnerLoop({
    durations: [700, 2_000, ...stepDurations],
    failOnName: 'frontend typecheck',
  })
  let message = ''
  try {
    await measureInnerLoop({
      root: '/tmp/example',
      processEnv: { PATH: '/usr/bin' },
      runCommand: fake.runCommand,
      now: fake.now,
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Inner-loop step "frontend typecheck" failed:')
  expect(message).toContain('bun run typecheck')
  expect(message).toContain('step failed')
  expect(fake.specs.map((spec) => spec.name)).not.toContain(
    'frontend unit tests',
  )
})

test('measureInnerLoop fails when the timed check:fast command fails', async () => {
  const fake = fakeInnerLoop({
    durations: [700, 2_000, ...stepDurations],
    failOnCheckFastCall: 2,
  })
  await expect(
    measureInnerLoop({
      root: '/tmp/example',
      processEnv: { PATH: '/usr/bin' },
      runCommand: fake.runCommand,
      now: fake.now,
    }),
  ).rejects.toThrow('bun run check:fast failed')
})

test('checkFastSpec runs the root check:fast command with the given environment', () => {
  expect(checkFastSpec('/tmp/example', { PATH: '/bin' })).toEqual({
    name: 'check:fast',
    command: 'bun',
    args: ['run', 'check:fast'],
    cwd: '/tmp/example',
    env: { PATH: '/bin' },
  })
})
