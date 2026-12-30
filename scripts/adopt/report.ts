import type { AdoptResult } from './command'

export function formatAdoptOutput(result: AdoptResult): string {
  return [
    `Adopted downstream product from Template release ${result.tag}.`,
    `Template remote "template" is fetch-only (push URL DISABLED); fetch releases with: git fetch template --tags`,
    `Product remote "origin" is ${result.productUrl}.`,
    `Branch "main" is at ${result.tag} and pushed to origin.`,
    '',
    'Next steps:',
    '  bun run setup',
    '  bun run init',
    '  bun run dev',
  ].join('\n')
}
