import { expect, test } from 'bun:test'
import { parseImportSpecifiers } from './imports'

test('parses static, re-export, side-effect, dynamic, and require imports', () => {
  const source = `
// import { ignored } from './commented'
/* export * from './blocked' */
import Default from './static-default'
import { named } from "./static-named"
import type { TypeOnly } from './static-type'
import './side-effect'
export { value } from './reexport-named'
export * from './reexport-star'
export * as namespace from './reexport-namespace'
const lazy = () => import('./dynamic')
const loaded = require('./required')
const metadata = import.meta.url
`
  expect(parseImportSpecifiers(source)).toEqual([
    { kind: 'static', specifier: './static-default' },
    { kind: 'static', specifier: './static-named' },
    { kind: 'static', specifier: './static-type' },
    { kind: 'static', specifier: './side-effect' },
    { kind: 'static', specifier: './reexport-named' },
    { kind: 'static', specifier: './reexport-star' },
    { kind: 'static', specifier: './reexport-namespace' },
    { kind: 'dynamic', specifier: './dynamic' },
    { kind: 'require', specifier: './required' },
  ])
})

test('marks non-literal dynamic and require specifiers and ignores member calls', () => {
  const source = `
const name = './ignored'
const lazy = (path: string) => import(path)
const loaded = require(name)
const member = object.require('./member')
`
  expect(parseImportSpecifiers(source)).toEqual([
    { kind: 'dynamic', specifier: null },
    { kind: 'require', specifier: null },
  ])
})

test('parses imports after JSX text containing apostrophes', () => {
  const source = `import { useState } from 'react'
export function App() {
  const [value] = useState(0)
  return <p>Don't panic {value}</p>
}
const lazy = () => import('./product/notes/internal')
`
  expect(parseImportSpecifiers(source)).toEqual([
    { kind: 'static', specifier: 'react' },
    { kind: 'dynamic', specifier: './product/notes/internal' },
  ])
})

test('marks template dynamic imports with interpolation as non-literal', () => {
  const source = 'const lazy = (name: string) => import(`./notes/${name}`)\n'
  expect(parseImportSpecifiers(source)).toEqual([
    { kind: 'dynamic', specifier: null },
  ])
})
