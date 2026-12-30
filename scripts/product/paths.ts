export const productOwnedPrefixes = [
  'backend/src/product/',
  'backend/tests/product/',
  'frontend/src/product/',
  'frontend/public/',
  'acceptance/product/',
] as const

export const generatedPrefixes = ['backend/.sqlx/'] as const

export function isProductOwnedPath(path: string): boolean {
  return productOwnedPrefixes.some((prefix) => path.startsWith(prefix))
}

export function isGeneratedPath(path: string): boolean {
  return generatedPrefixes.some((prefix) => path.startsWith(prefix))
}
