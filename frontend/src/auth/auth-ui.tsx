import type { ReactNode } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { FieldError } from '@/components/ui/field'

export function AuthNotice({ children }: { children: ReactNode }) {
  return (
    <Alert role="status">
      <AlertDescription className="text-foreground">{children}</AlertDescription>
    </Alert>
  )
}

export function AuthFormError({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

export function AuthFieldError({
  id,
  children,
}: {
  id: string
  children: ReactNode
}) {
  return <FieldError id={id}>{children}</FieldError>
}
