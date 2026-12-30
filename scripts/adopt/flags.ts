export const defaultTemplateRepositoryUrl =
  'https://github.com/0xd33p/rust-monorepo-template.git'

export const adoptUsage =
  'Usage: bun run adopt <product-repository-url>'

export function parseAdoptProductUrl(argv: string[]): string {
  if (argv.length === 0) {
    throw new Error(`Missing product repository URL.\n${adoptUsage}`)
  }
  if (argv.length > 1) {
    throw new Error(
      `Expected exactly one product repository URL, received ${argv.length} arguments.\n${adoptUsage}`,
    )
  }
  const [argument] = argv
  if (argument.startsWith('-')) {
    throw new Error(`Unknown argument "${argument}".\n${adoptUsage}`)
  }
  const productUrl = argument.trim()
  if (productUrl === '') {
    throw new Error(
      `Product repository URL must not be empty.\n${adoptUsage}`,
    )
  }
  return productUrl
}

export function resolveTemplateUrl(
  processEnv: NodeJS.ProcessEnv,
  override?: string,
): string {
  const candidate = override ?? processEnv.ADOPT_TEMPLATE_URL
  const trimmed = candidate?.trim() ?? ''
  return trimmed === '' ? defaultTemplateRepositoryUrl : trimmed
}
