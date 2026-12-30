import type { FeatureNewResult } from './command'

export function formatFeatureOutput(result: FeatureNewResult): string {
  const lines = [
    `Scaffolded feature "${result.spec.slug}" at ${result.spec.routePath} with permission "${result.spec.permissionCode}".`,
    '',
    'Changed product-owned files (left uncommitted for review):',
    ...result.changedFiles.map(
      (change) => `  ${change.status} ${change.path}`,
    ),
    '',
    'Next steps:',
    `  1. Review the changed files and complete the ${result.spec.slug} route, data, and page behaviour.`,
    '  2. Apply the new migration: bun run db:migrate.',
    '  3. Run the product checks: in backend/ run cargo test --all-features --test product; in frontend/ run bun run lint && bun run typecheck && bun run test && bun run build; from the repository root run bun run test.',
    '  4. The generated route uses a runtime query, so backend/.sqlx/ needs no regeneration; run bun run db:prepare after adding checked SQLx queries.',
  ]
  return lines.join('\n')
}
