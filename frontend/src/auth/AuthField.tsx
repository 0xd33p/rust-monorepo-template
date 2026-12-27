import type { ReactNode } from 'react'

interface AuthFieldProps {
  id: string
  label: string
  name: string
  type: 'email' | 'password'
  autoComplete: string
  value: string
  onChange: (value: string) => void
  error?: string
  describedBy?: string
  children?: ReactNode
}

export default function AuthField({
  id,
  label,
  name,
  type,
  autoComplete,
  value,
  onChange,
  error,
  describedBy,
  children,
}: AuthFieldProps) {
  const errorId = `${id}-error`
  const ariaDescribedBy =
    [describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={ariaDescribedBy}
        required
      />
      {children}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
