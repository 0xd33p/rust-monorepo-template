import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from './config'

const frontendDir = join(repoRoot, 'frontend')
const sourceDir = join(frontendDir, 'src')
const monitoringDir = join(sourceDir, 'monitoring')
const entryCss = join(sourceDir, 'index.css')
const legacyMarkers = [
  '@0xd33p/ui',
  'tdb-root',
  'tdb.reset',
  'tdb.base',
  'tdb.components',
  '@layer template',
]

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path))
    } else {
      files.push(path)
    }
  }
  return files.sort()
}

function cssFiles(dir: string): string[] {
  return sourceFiles(dir).filter((file) => file.endsWith('.css'))
}

test('index.css is the only stylesheet in frontend source', () => {
  expect(cssFiles(sourceDir).map((file) => relative(sourceDir, file))).toEqual([
    'index.css',
  ])
})

test('entry stylesheet imports the default Tailwind and shadcn stack', () => {
  const css = readFileSync(entryCss, 'utf8')
  expect(css.startsWith('@import "tailwindcss";')).toBe(true)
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
  expect(css.match(/@layer/g)?.length).toBe(1)
  expect(css).toContain('@layer base {')
  for (const marker of legacyMarkers) {
    expect(css.includes(marker)).toBe(false)
  }
  expect(css).toContain("--font-sans: 'Geist Variable', sans-serif;")
  expect(css).toContain('--background: oklch(1 0 0);')
  expect(css).toContain('.dark {')
})

test('shadcn configuration keeps the Base UI Nova defaults', () => {
  const config = JSON.parse(
    readFileSync(join(frontendDir, 'components.json'), 'utf8'),
  ) as {
    style: string
    rsc: boolean
    tsx: boolean
    iconLibrary: string
    tailwind: {
      css: string
      baseColor: string
      cssVariables: boolean
      prefix: string
    }
    aliases: Record<string, string>
  }
  expect(config.style).toBe('base-nova')
  expect(config.rsc).toBe(false)
  expect(config.tsx).toBe(true)
  expect(config.iconLibrary).toBe('lucide')
  expect(config.tailwind.css).toBe('src/index.css')
  expect(config.tailwind.baseColor).toBe('neutral')
  expect(config.tailwind.cssVariables).toBe(true)
  expect(config.tailwind.prefix).toBe('')
  expect(config.aliases).toEqual({
    components: '@/components',
    utils: '@/lib/utils',
    ui: '@/components/ui',
    lib: '@/lib',
    hooks: '@/hooks',
  })
})

test('legacy design system dependency, imports, and markers are gone', () => {
  const manifest = readFileSync(join(frontendDir, 'package.json'), 'utf8')
  expect(manifest.includes('@0xd33p/ui')).toBe(false)
  const lockfile = readFileSync(join(frontendDir, 'bun.lock'), 'utf8')
  expect(lockfile.includes('@0xd33p/ui')).toBe(false)
  const offending: string[] = []
  for (const file of sourceFiles(sourceDir)) {
    const source = readFileSync(file, 'utf8')
    for (const marker of legacyMarkers) {
      if (source.includes(marker)) {
        offending.push(`${relative(sourceDir, file)}: ${marker}`)
      }
    }
  }
  expect(offending).toEqual([])
  const main = readFileSync(join(sourceDir, 'main.tsx'), 'utf8')
  expect(main.match(/\.css['"]/g)?.length).toBe(1)
  expect(main.includes("import './index.css'")).toBe(true)
})

test('legacy stylesheets, hand-built chart, and orphaned style helpers are removed', () => {
  for (const removed of [
    'App.css',
    'app-shell.css',
    'monitoring/alerts/alerts.css',
    'monitoring/charts/charts.css',
    'monitoring/resources/resources.css',
    'monitoring/styles/panels.css',
    'monitoring/styles/shell.css',
    'monitoring/telemetry/telemetry.css',
    'monitoring/charts/LineChart.tsx',
  ]) {
    expect(existsSync(join(sourceDir, removed))).toBe(false)
  }
  expect(existsSync(join(monitoringDir, 'styles'))).toBe(false)
  expect(existsSync(join(repoRoot, 'acceptance', 'styles', 'css.ts'))).toBe(false)
  expect(existsSync(join(repoRoot, 'acceptance', 'styles'))).toBe(false)
})

test('monitoring screens use shadcn primitives and the shadcn Chart primitive', () => {
  const screens = [
    'MonitoringScreen.tsx',
    'alerts/AlertsPanel.tsx',
    'charts/TimeSeriesChart.tsx',
    'database/DatabaseOperationsPanel.tsx',
    'endpoints/EndpointTable.tsx',
    'kpis/KpiCards.tsx',
    'resources/ResourcePanel.tsx',
    'status/ServiceStatus.tsx',
    'table/TablePanel.tsx',
    'telemetry/AuthPanel.tsx',
    'telemetry/BackgroundTasksPanel.tsx',
  ]
  for (const relativePath of screens) {
    const path = join(monitoringDir, relativePath)
    expect(existsSync(path)).toBe(true)
    const source = readFileSync(path, 'utf8')
    expect(source.includes("from '@/components/ui/")).toBe(true)
    expect(
      /import\s+['"][^'"]+\.css['"]/.test(source),
      `${relativePath} imports a stylesheet`,
    ).toBe(false)
  }
  for (const file of sourceFiles(monitoringDir).filter((path) =>
    path.endsWith('.tsx'),
  )) {
    const source = readFileSync(file, 'utf8')
    expect(source.includes('@0xd33p/ui')).toBe(false)
    expect(/import\s+['"][^'"]+\.css['"]/.test(source)).toBe(false)
  }
  const chartsPanel = readFileSync(
    join(monitoringDir, 'charts', 'ChartsPanel.tsx'),
    'utf8',
  )
  expect(chartsPanel.includes("from './TimeSeriesChart'")).toBe(true)
  const timeSeries = readFileSync(
    join(monitoringDir, 'charts', 'TimeSeriesChart.tsx'),
    'utf8',
  )
  expect(timeSeries.includes("from '@/components/ui/chart'")).toBe(true)
  expect(timeSeries.includes("from 'recharts'")).toBe(true)
})

test('root element uses shadcn tokens instead of the legacy tdb-root class', () => {
  const html = readFileSync(join(frontendDir, 'index.html'), 'utf8')
  expect(html.includes('id="root"')).toBe(true)
  expect(html.includes('tdb-root')).toBe(false)
})

test('shared layout and CLI-installed shadcn primitives are installed', () => {
  for (const relativePath of [
    'layout/SignedInLayout.tsx',
    'layout/SignedInShell.tsx',
    'layout/AppSidebar.tsx',
    'layout/NavUser.tsx',
    'components/ui/sidebar.tsx',
    'components/ui/chart.tsx',
    'hooks/use-mobile.ts',
    'components/ui/alert.tsx',
    'components/ui/badge.tsx',
    'components/ui/table.tsx',
    'components/ui/textarea.tsx',
    'components/ui/card.tsx',
  ]) {
    expect(existsSync(join(sourceDir, relativePath))).toBe(true)
  }
  const manifest = JSON.parse(
    readFileSync(join(frontendDir, 'package.json'), 'utf8'),
  ) as { dependencies: Record<string, string> }
  expect(typeof manifest.dependencies.recharts).toBe('string')
})
