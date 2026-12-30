import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { AliasRule } from './aliases'

interface TsconfigOptions {
  baseUrl?: string
  paths?: Record<string, string[]>
}

interface TsconfigShape {
  compilerOptions?: TsconfigOptions
}

function stripJsonComments(input: string): string {
  let output = ''
  let index = 0
  let inString = false
  while (index < input.length) {
    const character = input[index]
    if (inString) {
      output += character
      if (character === '\\') {
        output += input[index + 1] ?? ''
        index += 2
        continue
      }
      if (character === '"') {
        inString = false
      }
      index++
      continue
    }
    if (character === '"') {
      inString = true
      output += character
      index++
      continue
    }
    if (character === '/' && input[index + 1] === '/') {
      while (index < input.length && input[index] !== '\n') {
        index++
      }
      continue
    }
    if (character === '/' && input[index + 1] === '*') {
      index += 2
      while (
        index < input.length &&
        !(input[index] === '*' && input[index + 1] === '/')
      ) {
        index++
      }
      index += 2
      continue
    }
    output += character
    index++
  }
  return output.replace(/,\s*([}\]])/g, '$1')
}

export function readTsconfigAliases(frontendDir: string): AliasRule[] {
  const rules: AliasRule[] = []
  for (const name of ['tsconfig.json', 'tsconfig.app.json']) {
    const configPath = join(frontendDir, name)
    if (!existsSync(configPath)) {
      continue
    }
    const config = JSON.parse(
      stripJsonComments(readFileSync(configPath, 'utf8')),
    ) as TsconfigShape
    const options = config.compilerOptions
    if (options?.paths === undefined) {
      continue
    }
    const baseDir =
      typeof options.baseUrl === 'string'
        ? resolve(dirname(configPath), options.baseUrl)
        : dirname(configPath)
    for (const [pattern, targets] of Object.entries(options.paths)) {
      const target = Array.isArray(targets) ? targets[0] : undefined
      if (typeof target !== 'string') {
        continue
      }
      rules.push({
        kind: pattern.includes('*') ? 'pattern' : 'exact',
        value: pattern,
        replacement: resolve(baseDir, target),
      })
    }
  }
  return rules
}
