import { createContext, useContext } from 'react'
import type { ProductModule } from './routing'

export const ProductContext = createContext<ProductModule | null>(null)

export function useProduct(): ProductModule {
  const product = useContext(ProductContext)
  if (product === null) {
    throw new Error('useProduct must be used inside ProductProvider')
  }
  return product
}
