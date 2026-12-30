import { useCallback, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { resendVerification } from '../api/auth'
import { isUnauthorized } from '../api/client'
import {
  RESEND_VERIFICATION_LABEL,
  RESEND_VERIFICATION_SENDING_LABEL,
  RESEND_VERIFICATION_SENT_MESSAGE,
  VERIFICATION_NOTICE_LABEL,
  VERIFICATION_NOTICE_MESSAGE,
  resendVerificationErrorMessage,
} from './messages'
import { RESEND_COOLDOWN_MS } from './verification'

interface VerificationNoticeProps {
  email: string
  onSessionExpired: () => void
}

type ResendOutcome =
  | { kind: 'sent' }
  | { kind: 'error'; message: string }
  | null

export default function VerificationNotice({
  email,
  onSessionExpired,
}: VerificationNoticeProps) {
  const [submitting, setSubmitting] = useState(false)
  const [coolingDown, setCoolingDown] = useState(false)
  const [outcome, setOutcome] = useState<ResendOutcome>(null)
  const timerRef = useRef<number | null>(null)

  const clearCooldownTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const handleLayoutRef = useCallback(
    (node: HTMLElement | null) => {
      if (node === null) {
        clearCooldownTimer()
      }
    },
    [clearCooldownTimer],
  )

  async function handleResend() {
    if (submitting || coolingDown) {
      return
    }
    setSubmitting(true)
    setOutcome(null)
    try {
      await resendVerification({ email })
      setOutcome({ kind: 'sent' })
      setCoolingDown(true)
      clearCooldownTimer()
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setCoolingDown(false)
      }, RESEND_COOLDOWN_MS)
    } catch (error) {
      if (isUnauthorized(error)) {
        onSessionExpired()
        return
      }
      setOutcome({
        kind: 'error',
        message: resendVerificationErrorMessage(error),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      ref={handleLayoutRef}
      aria-label={VERIFICATION_NOTICE_LABEL}
      className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/60 px-4 py-3 md:px-6"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium text-foreground">
          {VERIFICATION_NOTICE_MESSAGE}
        </p>
        {outcome?.kind === 'sent' && (
          <p role="status" className="text-sm text-muted-foreground">
            {RESEND_VERIFICATION_SENT_MESSAGE}
          </p>
        )}
        {outcome?.kind === 'error' && (
          <Alert variant="destructive">
            <AlertDescription>{outcome.message}</AlertDescription>
          </Alert>
        )}
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleResend}
        disabled={submitting || coolingDown}
        aria-busy={submitting ? true : undefined}
      >
        {submitting
          ? RESEND_VERIFICATION_SENDING_LABEL
          : RESEND_VERIFICATION_LABEL}
      </Button>
    </section>
  )
}
