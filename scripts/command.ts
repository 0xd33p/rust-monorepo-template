import { spawn } from 'node:child_process'
import { commandLine, type CommandSpec } from './commands'

export interface CommandResult {
  status: number
  stdout: string
  stderr: string
}

export function runCommand(
  spec: CommandSpec,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', (error) => {
      resolve({ status: 127, stdout, stderr: `${stderr}${error.message}` })
    })
    child.on('close', (code, signal) => {
      resolve({
        status: code ?? (signal ? 1 : 0),
        stdout,
        stderr,
      })
    })
  })
}

export function outputTail(result: CommandResult): string {
  const text = result.stderr.trim() || result.stdout.trim()
  return text.split('\n').slice(-20).join('\n')
}

export function describeFailure(
  spec: CommandSpec,
  result: CommandResult,
): string {
  const tail = outputTail(result)
  return `${commandLine(spec)} failed in ${spec.cwd} with code ${result.status}${tail ? `\n${tail}` : ''}`
}

export function requireSuccess(
  spec: CommandSpec,
  result: CommandResult,
): CommandResult {
  if (result.status !== 0) {
    throw new Error(describeFailure(spec, result))
  }
  return result
}
