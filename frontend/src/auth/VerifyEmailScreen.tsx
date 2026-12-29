import { Suspense, use, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { fetchCurrentUser, verifyEmail, type User } from '../api/auth'
import { useProduct } from '../productContext'
import {
  INVALID_VERIFICATION_LINK_MESSAGE,
  VERIFICATION_SUCCESS_MESSAGE,
  verifyEmailErrorMessage,
} from './messages'
import { verifyTokenFromHash } from './verify-token'
import './auth.css'

type VerificationOutcome =
  | { status: 'verified_signed_in' }
  | { status: 'verified_signed_out' }
  | { status: 'invalid' }
  | { status: 'error'; message: string }

const inFlightVerifications = new Map<string, Promise<VerificationOutcome>>()

interface VerifyEmailScreenProps {
  signedIn: boolean
  onVerified: (user: User) => void
}

async function verifyAndRefresh(
  token: string,
  signedIn: boolean,
  onVerified: (user: User) => void,
): Promise<VerificationOutcome> {
  try {
    await verifyEmail({ token })
  } catch (error) {
    const mapped = verifyEmailErrorMessage(error)
    if (mapped.field === 'token') {
      return { status: 'invalid' }
    }
    return { status: 'error', message: mapped.message }
  }

  if (!signedIn) {
    return { status: 'verified_signed_out' }
  }

  try {
    const user = await fetchCurrentUser()
    if (user === null) {
      return { status: 'verified_signed_out' }
    }
    onVerified(user)
    return { status: 'verified_signed_in' }
  } catch {
    return { status: 'verified_signed_in' }
  }
}

function startVerification(
  token: string,
  signedIn: boolean,
  onVerified: (user: User) => void,
): Promise<VerificationOutcome> {
  const pending = inFlightVerifications.get(token)
  if (pending) {
    return pending
  }
  const request = verifyAndRefresh(token, signedIn, onVerified).finally(() => {
    inFlightVerifications.delete(token)
  })
  inFlightVerifications.set(token, request)
  return request
}

interface CardProps {
  linkTo: string
  linkLabel: string
  children: ReactNode
}

function VerificationCard({ linkTo, linkLabel, children }: CardProps) {
  const product = useProduct()
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="verify-email-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="verify-email-title">Xác minh email</h1>
        </header>
        <div className="auth-form">{children}</div>
        <p className="auth-switch">
          <Link className="auth-link" to={linkTo}>
            {linkLabel}
          </Link>
        </p>
      </section>
    </main>
  )
}

function OutcomeCard({
  outcome,
  signedIn,
}: {
  outcome: VerificationOutcome
  signedIn: boolean
}) {
  const product = useProduct()
  if (outcome.status === 'verified_signed_in') {
    return (
      <VerificationCard
        linkTo={product.homePath}
        linkLabel={`Tiếp tục tới ${product.name}`}
      >
        <p className="auth-notice" role="status">
          {VERIFICATION_SUCCESS_MESSAGE}
        </p>
      </VerificationCard>
    )
  }
  if (outcome.status === 'verified_signed_out') {
    return (
      <VerificationCard linkTo="/login" linkLabel="Đăng nhập">
        <p className="auth-notice" role="status">
          {VERIFICATION_SUCCESS_MESSAGE}
        </p>
      </VerificationCard>
    )
  }
  const message =
    outcome.status === 'invalid'
      ? INVALID_VERIFICATION_LINK_MESSAGE
      : outcome.message
  return (
    <VerificationCard
      linkTo={signedIn ? product.homePath : '/login'}
      linkLabel={signedIn ? `Về ${product.name}` : 'Quay lại đăng nhập'}
    >
      <p className="form-error" role="alert">
        {message}
      </p>
    </VerificationCard>
  )
}

function VerifyingContent({
  promise,
  signedIn,
}: {
  promise: Promise<VerificationOutcome>
  signedIn: boolean
}) {
  const outcome = use(promise)
  return <OutcomeCard outcome={outcome} signedIn={signedIn} />
}

function VerifyingRoute({
  token,
  signedIn,
  onVerified,
}: {
  token: string
  signedIn: boolean
  onVerified: (user: User) => void
}) {
  const product = useProduct()
  const [promise] = useState(() =>
    startVerification(token, signedIn, onVerified),
  )
  return (
    <Suspense
      fallback={
        <VerificationCard
          linkTo={signedIn ? product.homePath : '/login'}
          linkLabel={signedIn ? `Về ${product.name}` : 'Quay lại đăng nhập'}
        >
          <p className="auth-notice" role="status">
            Đang xác minh email…
          </p>
        </VerificationCard>
      }
    >
      <VerifyingContent promise={promise} signedIn={signedIn} />
    </Suspense>
  )
}

export default function VerifyEmailScreen({
  signedIn,
  onVerified,
}: VerifyEmailScreenProps) {
  const location = useLocation()
  const token = verifyTokenFromHash(location.hash)
  const product = useProduct()

  if (token === null) {
    return (
      <VerificationCard
        linkTo={signedIn ? product.homePath : '/login'}
        linkLabel={signedIn ? `Về ${product.name}` : 'Quay lại đăng nhập'}
      >
        <p className="form-error" role="alert">
          {INVALID_VERIFICATION_LINK_MESSAGE}
        </p>
      </VerificationCard>
    )
  }

  return (
    <VerifyingRoute
      key={token}
      token={token}
      signedIn={signedIn}
      onVerified={onVerified}
    />
  )
}
