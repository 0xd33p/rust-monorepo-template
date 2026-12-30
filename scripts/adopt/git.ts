import type { CommandSpec } from '../command-specs'

export function gitSpec(
  root: string,
  name: string,
  args: string[],
): CommandSpec {
  return { name, command: 'git', args, cwd: root }
}
