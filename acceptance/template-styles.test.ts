import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from './config'

const layerOrder =
  '@layer theme, base, components, template, tdb.reset, tdb.base, tdb.components, utilities;'
const sourceDir = join(repoRoot, 'frontend', 'src')
const legacyDesignSystemImport = "import '@0xd33p/ui/styles.css'"
const migratedScreens = [
  'auth/AuthScreen.tsx',
  'auth/ForgotPasswordScreen.tsx',
  'auth/ResetPasswordScreen.tsx',
  'auth/VerifyEmailScreen.tsx',
  'auth/SessionErrorScreen.tsx',
  'setup/SetupScreen.tsx',
  'admin/AdminLoginScreen.tsx',
  'components/login-form.tsx',
  'components/signup-form.tsx',
]
const unMigratedScreens = [
  'auth/ChangePasswordScreen.tsx',
  'auth/VerificationNotice.tsx',
  'admin/RoleForm.tsx',
  'admin/UserAssignment.tsx',
  'monitoring/MonitoringScreen.tsx',
]
const nativeControlSelector =
  /(^|[\s>+~,(])(button|input|textarea|select)(?=$|[\s>+~,.:#\[)])/

function cssFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...cssFiles(path))
    } else if (entry.name.endsWith('.css')) {
      files.push(path)
    }
  }
  return files.sort()
}

function wrapperClosesAtEnd(css: string): boolean {
  if (!css.startsWith('@layer template {')) {
    return false
  }
  let depth = 0
  let quote: string | null = null
  let inComment = false
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index]
    const next = css[index + 1]
    if (inComment) {
      if (char === '*' && next === '/') {
        inComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      if (char === '\\') {
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '/' && next === '*') {
      inComment = true
      index += 1
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index === css.length - 1
      }
    }
  }
  return false
}

function selectorPreludes(css: string): string[] {
  const preludes: string[] = []
  let buffer = ''
  let quote: string | null = null
  let inComment = false
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index]
    const next = css[index + 1]
    if (inComment) {
      if (char === '*' && next === '/') {
        inComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      buffer += char
      if (char === '\\') {
        buffer += next
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '/' && next === '*') {
      inComment = true
      index += 1
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      buffer += char
    } else if (char === '{') {
      const prelude = buffer.trim()
      if (prelude && !prelude.startsWith('@')) {
        preludes.push(prelude)
      }
      buffer = ''
    } else if (char === '}' || char === ';') {
      buffer = ''
    } else {
      buffer += char
    }
  }
  return preludes
}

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

test('login and signup blocks and sidebar block are installed', () => {
  for (const relative of [
    'components/app-sidebar.tsx',
    'components/nav-user.tsx',
    'components/ui/sidebar.tsx',
    'hooks/use-mobile.ts',
    'components/ui/alert.tsx',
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
  const authCss = readFileSync(join(sourceDir, 'auth', 'auth.css'), 'utf8')
  for (const selector of [
    '.auth-forgot',
    '.session-error',
    '.requirements',
    '.session-error-action',
  ]) {
    expect(authCss.includes(selector)).toBe(false)
  }
  const appCss = readFileSync(join(sourceDir, 'App.css'), 'utf8')
  expect(appCss.includes('.session-error')).toBe(false)
})

test('entry layer order is declared before legacy design-system styles load', () => {
  const main = readFileSync(join(sourceDir, 'main.tsx'), 'utf8')
  const entryImport = main.indexOf("import './index.css'")
  const designSystemImport = main.indexOf(legacyDesignSystemImport)
  expect(entryImport).toBeGreaterThanOrEqual(0)
  expect(designSystemImport).toBeGreaterThan(entryImport)
})
