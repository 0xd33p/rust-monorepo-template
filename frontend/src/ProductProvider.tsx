import type { ReactNode } from 'react'
import { ProductContext } from './productContext'
import type { ProductModule } from './routing'

export default function ProductProvider({
  product,
  children,
}: {
  product: ProductModule
  children: ReactNode
}) {
  return (
    <ProductContext.Provider value={product}>
      {children}
    </ProductContext.Provider>
  )
}
