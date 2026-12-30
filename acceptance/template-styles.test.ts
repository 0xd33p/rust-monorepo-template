import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from './config'
import {
  cssFiles,
  nativeControlSelector,
  selectorPreludes,
  wrapperClosesAtEnd,
} from './styles/css'

const layerOrder =
  '@layer theme, base, components, template, tdb.reset, tdb.base, tdb.components, utilities;'
const sourceDir = join(repoRoot, 'frontend', 'src')
const legacyDesignSystemImport = "import '@0xd33p/ui/styles.css'"
const migratedScreens = [
  'auth/AuthScreen.tsx',
  'auth/ChangePasswordScreen.tsx',
  'auth/ForgotPasswordScreen.tsx',
  'auth/ResetPasswordScreen.tsx',
  'auth/VerificationNotice.tsx',
  'auth/VerifyEmailScreen.tsx',
  'auth/SessionErrorScreen.tsx',
  'setup/SetupScreen.tsx',
  'admin/AdminLoginScreen.tsx',
  'admin/AdminLayout.tsx',
  'admin/AdminDenied.tsx',
  'admin/PermissionList.tsx',
  'admin/RoleForm.tsx',
  'admin/RoleItem.tsx',
  'admin/RoleList.tsx',
  'admin/UserAssignment.tsx',
  'admin/UserItem.tsx',
  'components/login-form.tsx',
  'components/signup-form.tsx',
]
const unMigratedScreens = ['monitoring/MonitoringScreen.tsx']

test('entry stylesheet imports the shadcn default stack in the transitional layer order', () => {
  const css = readFileSync(join(sourceDir, 'index.css'), 'utf8')
  expect(css.startsWith(`${layerOrder}\n`)).toBe(true)
  const imports = [
    '@import "tailwindcss";',
    '@import "tw-animate-css";',
    '@import "shadcn/tailwind.css";',
    '@import "@fontsource-variable/geist";',
  ]
  let previous = -1
  for (const entry of imports) {
    const at = css.indexOf(entry)
    expect(at).toBeGreaterThan(previous)
    previous = at
  }
  expect(css).toContain("--font-sans: 'Geist Variable', sans-serif;")
  expect(css).toContain('--background: oklch(1 0 0);')
  expect(css).toContain('.dark {')
})

test('shadcn configuration keeps the Base UI Nova defaults', () => {
  const config = JSON.parse(
    readFileSync(join(repoRoot, 'frontend', 'components.json'), 'utf8'),
  ) as {
    style: string
    rsc: boolean
    tsx: boolean
    iconLibrary: string
    tailwind: { css: string; baseColor: string; cssVariables: boolean }
    aliases: Record<string, string>
  }
  expect(config.style).toBe('base-nova')
  expect(config.rsc).toBe(false)
  expect(config.tsx).toBe(true)
  expect(config.iconLibrary).toBe('lucide')
  expect(config.tailwind.css).toBe('src/index.css')
  expect(config.tailwind.baseColor).toBe('neutral')
  expect(config.tailwind.cssVariables).toBe(true)
  expect(config.aliases).toEqual({
    components: '@/components',
    utils: '@/lib/utils',
    ui: '@/components/ui',
    lib: '@/lib',
    hooks: '@/hooks',
  })
})

test('legacy template stylesheets stay fully wrapped in @layer template', () => {
  const files = cssFiles(sourceDir).filter(
    (file) => !file.endsWith('/index.css'),
  )
  expect(files.length).toBeGreaterThan(0)
  const unlayered: string[] = []
  for (const file of files) {
    const css = readFileSync(file, 'utf8').trim()
    if (!wrapperClosesAtEnd(css)) {
      unlayered.push(file)
    }
  }
  expect(unlayered).toEqual([])
})

test('template stylesheets do not style native form controls', () => {
  const offending: string[] = []
  for (const file of cssFiles(sourceDir)) {
    for (const prelude of selectorPreludes(readFileSync(file, 'utf8'))) {
      for (const selector of prelude.split(',')) {
        if (nativeControlSelector.test(selector.trim())) {
          offending.push(`${file}: ${selector.trim()}`)
        }
      }
    }
  }
  expect(offending).toEqual([])
})

test('migrated screens use shadcn primitives and un-migrated screens keep @0xd33p/ui', () => {
  for (const relative of migratedScreens) {
    const path = join(sourceDir, relative)
    expect(existsSync(path)).toBe(true)
    const source = readFileSync(path, 'utf8')
    expect(source.includes('@0xd33p/ui')).toBe(false)
    expect(
      source.includes('@/components/') ||
        source.includes('../components/login-form') ||
        source.includes('../components/signup-form'),
    ).toBe(true)
  }
  for (const relative of unMigratedScreens) {
    const source = readFileSync(join(sourceDir, relative), 'utf8')
    expect(source.includes('@0xd33p/ui')).toBe(true)
  }
  const main = readFileSync(join(sourceDir, 'main.tsx'), 'utf8')
  expect(main.includes(legacyDesignSystemImport)).toBe(true)
})

test('admin frontend modules no longer import @0xd33p/ui', () => {
  const adminDir = join(sourceDir, 'admin')
  const files = readdirSync(adminDir).filter(
    (file) => file.endsWith('.tsx') || file.endsWith('.ts'),
  )
  expect(files.length).toBeGreaterThan(0)
  for (const file of files) {
    const source = readFileSync(join(adminDir, file), 'utf8')
    expect(source.includes('@0xd33p/ui')).toBe(false)
  }
})

test('login and signup blocks and the shared layout are installed', () => {
  for (const relative of [
    'layout/SignedInLayout.tsx',
    'layout/SignedInShell.tsx',
    'layout/AppSidebar.tsx',
    'layout/NavUser.tsx',
    'components/ui/sidebar.tsx',
    'hooks/use-mobile.ts',
    'components/ui/alert.tsx',
    'components/ui/badge.tsx',
    'components/ui/table.tsx',
    'components/ui/textarea.tsx',
  ]) {
    expect(existsSync(join(sourceDir, relative))).toBe(true)
  }
})

test('root element uses shadcn tokens instead of the legacy tdb-root class', () => {
  const html = readFileSync(join(repoRoot, 'frontend', 'index.html'), 'utf8')
  expect(html.includes('id="root"')).toBe(true)
  expect(html.includes('tdb-root')).toBe(false)
})

test('dead migrated-screen selectors and stylesheets are removed', () => {
  expect(
    existsSync(join(sourceDir, 'admin', 'styles', 'login.css')),
  ).toBe(false)
  for (const removed of [
    'auth/auth.css',
    'auth/verification-notice.css',
    'product/notes/notes.css',
    'product/notes/note-list.css',
  ]) {
    expect(existsSync(join(sourceDir, removed))).toBe(false)
  }
  expect(existsSync(join(sourceDir, 'admin', 'styles'))).toBe(false)
  const appCss = readFileSync(join(sourceDir, 'App.css'), 'utf8')
  expect(appCss.includes('.session-error')).toBe(false)
  for (const selector of [
    '.auth-forgot',
    '.session-error',
    '.requirements',
    '.session-error-action',
    '.lede',
    '.field-hint',
    '.field-error',
    '.form-error',
    '.confirm-label',
  ]) {
    expect(appCss.includes(selector)).toBe(false)
  }
  const shellCss = readFileSync(join(sourceDir, 'app-shell.css'), 'utf8')
  expect(shellCss.includes('.header-link')).toBe(false)
  expect(
    existsSync(join(sourceDir, 'app-shell.css')),
  ).toBe(true)
})

test('entry layer order is declared before legacy design-system styles load', () => {
  const main = readFileSync(join(sourceDir, 'main.tsx'), 'utf8')
  const entryImport = main.indexOf("import './index.css'")
  const designSystemImport = main.indexOf(legacyDesignSystemImport)
  expect(entryImport).toBeGreaterThanOrEqual(0)
  expect(designSystemImport).toBeGreaterThan(entryImport)
})
