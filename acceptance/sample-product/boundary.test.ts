import { expect, test } from 'bun:test'
import { assertProductOwnedChanges, parsePorcelain } from './boundary'

test('porcelain parser consumes rename source paths without inventing entries', () => {
  const parsed = parsePorcelain(
    [
      'RM acceptance/product/notes/composer.ts',
      'acceptance/notes/composer.ts',
      'R  frontend/src/product/NewPage.tsx',
      'frontend/src/product/OldPage.tsx',
      '?? backend/src/product/projects.rs',
    ].join('\0') + '\0',
  )

  expect(parsed).toEqual([
    {
      status: 'RM',
      path: 'acceptance/product/notes/composer.ts',
      previousPath: 'acceptance/notes/composer.ts',
    },
    {
      status: 'R ',
      path: 'frontend/src/product/NewPage.tsx',
      previousPath: 'frontend/src/product/OldPage.tsx',
    },
    { status: '??', path: 'backend/src/product/projects.rs' },
  ])
})

test('sample product boundary accepts product changes, new migrations, and regenerated cache', () => {
  const changes = parsePorcelain(
    [
      ' M frontend/src/product/index.ts',
      ' D frontend/src/product/notes/NoteList.tsx',
      'R  frontend/src/product/ProjectsPage.tsx',
      'frontend/src/product/HomePage.tsx',
      '?? backend/src/product/projects.rs',
      ' D backend/tests/product/notes.rs',
      '?? backend/tests/product/feature.rs',
      '?? backend/migrations/20261229000000_remove_notes.sql',
      '?? acceptance/product/config.ts',
      '?? frontend/public/new-logo.svg',
      ' M backend/.sqlx/query-abc.json',
      ' D backend/.sqlx/query-notes.json',
    ].join('\0') + '\0',
  )

  expect(() => assertProductOwnedChanges(changes)).not.toThrow()
})

test('sample product boundary rejects template-owned, migration, and cross-boundary changes', () => {
  for (const entries of [
    [' M frontend/src/App.tsx'],
    [' D backend/migrations/20261227000003_create_notes.sql'],
    [' M backend/migrations/20261227000003_create_notes.sql'],
    [
      'R  backend/migrations/20261229000000_remove_notes.sql',
      'backend/migrations/20261227000003_create_notes.sql',
    ],
    [
      'R  backend/src/product/projects.rs',
      'backend/src/features/custom.rs',
    ],
    ['?? backend/src/features/custom.rs'],
    [' M acceptance/run.ts'],
  ]) {
    const changes = parsePorcelain(entries.join('\0') + '\0')
    expect(() => assertProductOwnedChanges(changes)).toThrow()
  }
})
