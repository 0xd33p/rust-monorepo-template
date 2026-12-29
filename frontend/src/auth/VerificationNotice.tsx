import { Button } from '@0xd33p/ui'
import { useCallback, useRef, useState } from 'react'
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
import './auth.css'
import './verification-notice.css'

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
      className="auth-notice verification-notice"
      aria-label={VERIFICATION_NOTICE_LABEL}
    >
      <div className="verification-notice-body">
        <p className="verification-notice-copy">
          {VERIFICATION_NOTICE_MESSAGE}
        </p>
        {outcome?.kind === 'sent' && (
          <p className="verification-notice-status" role="status">
            {RESEND_VERIFICATION_SENT_MESSAGE}
          </p>
        )}
        {outcome?.kind === 'error' && (
          <p className="form-error verification-notice-error" role="alert">
            {outcome.message}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleResend}
        loading={submitting}
        disabled={submitting || coolingDown}
      >
        {submitting
          ? RESEND_VERIFICATION_SENDING_LABEL
          : RESEND_VERIFICATION_LABEL}
      </Button>
    </section>
  )
}
