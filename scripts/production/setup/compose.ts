import type { CommandSpec } from '../../command-specs'
import type { ProductionMode } from '../types'

export interface ComposeCommandInput {
  name: string
  root: string
  projectName: string
  envFile: string
  mode: ProductionMode
  env: NodeJS.ProcessEnv
  args: string[]
}

export function composeFiles(mode: ProductionMode): string[] {
  return mode === 'standalone'
    ? ['compose.production.yaml', 'compose.production.standalone.yaml']
    : ['compose.production.yaml']
}

export function composeCommandSpec(input: ComposeCommandInput): CommandSpec {
  const files = composeFiles(input.mode).flatMap((file) => ['-f', file])
  return {
    name: input.name,
    command: 'docker',
    args: [
      'compose',
      '-p',
      input.projectName,
      '--env-file',
      input.envFile,
      ...files,
      ...input.args,
    ],
    cwd: input.root,
    env: input.env,
  }
}

export interface ComposeModeInput {
  root: string
  projectName: string
  envFile: string
  mode: ProductionMode
  env: NodeJS.ProcessEnv
}

export function composeBuildSpec(input: ComposeModeInput): CommandSpec {
  return composeCommandSpec({
    ...input,
    name: 'build production images',
    args: ['build', 'backend', 'web'],
  })
}

export function composeUpSpec(input: ComposeModeInput): CommandSpec {
  return composeCommandSpec({
    ...input,
    name: `compose up ${input.mode}`,
    args: ['up', '-d'],
  })
}

export function composeDownSpec(input: ComposeModeInput): CommandSpec {
  return composeCommandSpec({
    ...input,
    name: `compose down ${input.mode}`,
    args: ['down', '-v', '--remove-orphans'],
  })
}
