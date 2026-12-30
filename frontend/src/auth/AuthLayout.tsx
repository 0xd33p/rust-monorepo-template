import type { ReactNode } from 'react'
import { useProduct } from '../productContext'

interface AuthLayoutProps {
  labelledBy: string
  brandLabel?: string
  children: ReactNode
}

export default function AuthLayout({
  labelledBy,
  brandLabel,
  children,
}: AuthLayoutProps) {
  const product = useProduct()
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2 self-center font-medium">
          <img src={product.logo} alt="" className="size-6" />
          <span>{brandLabel ?? product.name}</span>
        </div>
        <section aria-labelledby={labelledBy}>{children}</section>
      </div>
    </main>
  )
}
