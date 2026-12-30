import { spawnSync } from 'node:child_process'
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  runCommand as realRunCommand,
  type CommandResult,
} from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { repoRoot } from '../repo'

const fixturePaths = [
  'docs/ARCHITECTURE.md',
  'backend/migrations',
  'frontend/src/routing.ts',
  'frontend/public',
  'acceptance/config.ts',
]

const productFiles: Record<string, string> = {
  'backend/src/product/mod.rs': `use axum::Router;
use crate::state::AppState;
mod database_operation;
mod notes;
mod permission;
pub use database_operation::ProductDatabaseOperation;
pub use permission::{NotesRead, ProductPermission};
pub fn routes() -> Router<AppState> {
    Router::new().merge(notes::routes())
}
`,
  'backend/src/product/permission.rs': `pub enum ProductPermission {
    NotesRead,
}
`,
  'backend/src/product/database_operation.rs': `pub enum ProductDatabaseOperation {
    NotesList,
}
`,
  'backend/src/product/notes/mod.rs': 'pub fn routes() {}\n',
  'backend/tests/product/main.rs': 'mod notes;\n',
  'backend/tests/product/notes.rs': '#[test] fn notes() {}\n',
  'frontend/src/product/index.ts': 'export const product = null\n',
  'frontend/src/product/notes/NotesPage.tsx':
    'export default function NotesPage() { return null }\n',
  'acceptance/product/config.ts': 'export const productConfig = {}\n',
  'acceptance/product/index.ts': 'export {}\n',
  'acceptance/product/notes/scenario.ts': 'export {}\n',
}

export interface FixtureOptions {
  withNotes?: boolean
}

function git(root: string, args: string[]): void {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed in ${root}\n${result.stderr || result.stdout}`,
    )
  }
}

export async function writeText(
  root: string,
  path: string,
  content: string,
): Promise<void> {
  const target = join(root, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

export async function createFixture(
  options: FixtureOptions = {},
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'init-product-'))
  for (const path of fixturePaths) {
    const target = join(root, path)
    await mkdir(dirname(target), { recursive: true })
    await cp(join(repoRoot, path), target, { recursive: true })
  }
  for (const [path, content] of Object.entries(productFiles)) {
    await writeText(root, path, content)
  }
  await writeText(root, 'backend/src/main.rs', 'fn main() {}\n')
  await writeText(
    root,
    'frontend/src/App.tsx',
    'export default function App() { return null }\n',
  )
  await writeText(
    root,
    'backend/.sqlx/query-old.json',
    '{"query":"select * from notes"}\n',
  )
  if (options.withNotes === false) {
    await rm(join(root, 'backend/src/product/notes'), {
      recursive: true,
      force: true,
    })
    await writeText(
      root,
      'backend/src/product/mod.rs',
      'use axum::Router;\n',
    )
  }
  git(root, ['init', '-q'])
  git(root, ['config', 'user.email', 'init-test@example.invalid'])
  git(root, ['config', 'user.name', 'Init Test'])
  git(root, ['add', '-A'])
  git(root, ['commit', '-qm', 'baseline'])
  return root
}

export async function listFiles(root: string, dir = root): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git') {
      continue
    }
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, path)))
    } else {
      files.push(path.slice(root.length + 1))
    }
  }
  return files.sort()
}

export async function snapshot(root: string): Promise<Map<string, string>> {
  const entries = await Promise.all(
    (await listFiles(root)).map(async (path) => [
      path,
      await readFile(join(root, path), 'utf8'),
    ] as const),
  )
  return new Map(entries)
}

export async function regenerateFakeCache(root: string): Promise<void> {
  const cacheDir = join(root, 'backend', '.sqlx')
  await rm(cacheDir, { recursive: true, force: true })
  await mkdir(cacheDir, { recursive: true })
  await writeFile(
    join(cacheDir, 'query-starter.json'),
    '{"query":"select 1"}\n',
  )
}

export interface HybridRunnerOptions {
  root: string
  databaseAvailable?: boolean
  prepareFails?: boolean
  onPrepare?: () => Promise<void>
}

export interface HybridRunner {
  specs: CommandSpec[]
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
}

function isSqlxCommand(spec: CommandSpec, ...args: string[]): boolean {
  return (
    spec.command === 'cargo' &&
    args.every((arg, index) => spec.args[index] === arg)
  )
}

export function createHybridRunner(options: HybridRunnerOptions): HybridRunner {
  const specs: CommandSpec[] = []
  const runCommand = async (spec: CommandSpec): Promise<CommandResult> => {
    specs.push(spec)
    if (spec.command === 'git') {
      return realRunCommand(spec)
    }
    if (isSqlxCommand(spec, 'sqlx', 'migrate', 'info')) {
      if (options.databaseAvailable === false) {
        return {
          status: 1,
          stdout: '',
          stderr:
            'error communicating with database: Connection refused (os error 111)',
        }
      }
      return { status: 0, stdout: '', stderr: '' }
    }
    if (isSqlxCommand(spec, 'sqlx', 'prepare')) {
      if (options.prepareFails) {
        return { status: 1, stdout: '', stderr: 'sqlx prepare failed' }
      }
      if (options.onPrepare) {
        await options.onPrepare()
      } else {
        await regenerateFakeCache(options.root)
      }
      return { status: 0, stdout: '', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { specs, runCommand }
}

export function commandLines(specs: CommandSpec[]): string[] {
  return specs
    .filter((spec) => spec.command !== 'git')
    .map((spec) => [spec.command, ...spec.args].join(' '))
}
