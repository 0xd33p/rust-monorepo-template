import { expect, test } from 'bun:test'
import { assertInitChanges, parseStatus } from './report'

test('parseStatus reads nul-delimited porcelain entries in path order', () => {
  expect(
    parseStatus(
      ' M backend/src/product/mod.rs\0?? backend/migrations/20261230000000_remove_notes.sql\0 D frontend/src/product/notes/NotesPage.tsx\0',
    ),
  ).toEqual([
    { status: '??', path: 'backend/migrations/20261230000000_remove_notes.sql' },
    { status: ' M', path: 'backend/src/product/mod.rs' },
    { status: ' D', path: 'frontend/src/product/notes/NotesPage.tsx' },
  ])
})

test('assertInitChanges rejects template-owned and modified published migration paths', () => {
  expect(() =>
    assertInitChanges([
      { status: ' M', path: 'backend/src/product/mod.rs' },
      {
        status: '??',
        path: 'backend/migrations/20261230000000_remove_notes.sql',
      },
      { status: '??', path: 'backend/.sqlx/query-new.json' },
      { status: ' D', path: 'backend/.sqlx/query-old.json' },
    ]),
  ).not.toThrow()

  expect(() =>
    assertInitChanges([
      { status: ' M', path: 'backend/src/main.rs' },
    ]),
  ).toThrow('bun run init changed template-owned files:\nM backend/src/main.rs')

  expect(() =>
    assertInitChanges([
      {
        status: ' M',
        path: 'backend/migrations/20261227000003_create_notes.sql',
      },
    ]),
  ).toThrow('published migrations are append-only')

  expect(() =>
    assertInitChanges([
      {
        status: ' D',
        path: 'backend/migrations/20261227000003_create_notes.sql',
      },
    ]),
  ).toThrow('published migrations are append-only')
})
