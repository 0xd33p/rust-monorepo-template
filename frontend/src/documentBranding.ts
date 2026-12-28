import type { ProductModule } from './routing'

export function applyDocumentBranding(product: ProductModule): void {
  document.title = product.pageTitle
  const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  const icon = existing ?? document.createElement('link')
  icon.rel = 'icon'
  icon.href = product.logo
  if (!existing) {
    document.head.append(icon)
  }
}
