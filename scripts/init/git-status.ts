import type { CommandSpec } from '../command-specs'

export function gitStatusSpec(root: string, nul: boolean): CommandSpec {
  const args = [
    'status',
    '--porcelain=v1',
    '--untracked-files=all',
    '--no-renames',
  ]
  if (nul) {
    args.push('-z')
  }
  return { name: 'git status', command: 'git', args, cwd: root }
}
