import { Suspense, use, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { fetchCurrentUser, verifyEmail, type User } from '../api/auth'
import { useProduct } from '../productContext'
import AuthLayout from './AuthLayout'
import { AuthFormError, AuthNotice } from './auth-ui'
import {
  INVALID_VERIFICATION_LINK_MESSAGE,
  VERIFICATION_SUCCESS_MESSAGE,
} from './messages'
import { verifyAndRefreshUser, type VerificationOutcome } from './verify-email'
import { verifyTokenFromHash } from './verify-token'

const inFlightVerifications = new Map<string, Promise<VerificationOutcome>>()

interface VerifyEmailScreenProps {
  signedIn: boolean
  onVerified: (user: User) => void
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
  const request = verifyAndRefreshUser(token, signedIn, {
    verify: verifyEmail,
    refreshUser: fetchCurrentUser,
    onVerified,
  }).finally(() => {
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
  return (
    <AuthLayout labelledBy="verify-email-title">
      <Card>
        <CardHeader>
          <CardTitle
            id="verify-email-title"
            role="heading"
            aria-level={1}
          >
            Xác minh email
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {children}
          <p className="text-center text-sm text-muted-foreground">
            <a
              href={linkTo}
              className="underline underline-offset-4 hover:text-foreground"
            >
              {linkLabel}
            </a>
          </p>
        </CardContent>
      </Card>
    </AuthLayout>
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
        <AuthNotice>{VERIFICATION_SUCCESS_MESSAGE}</AuthNotice>
      </VerificationCard>
    )
  }
  if (outcome.status === 'verified_signed_out') {
    return (
      <VerificationCard linkTo="/login" linkLabel="Đăng nhập">
        <AuthNotice>{VERIFICATION_SUCCESS_MESSAGE}</AuthNotice>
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
      <AuthFormError>{message}</AuthFormError>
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
          <AuthNotice>Đang xác minh email…</AuthNotice>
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
        <AuthFormError>{INVALID_VERIFICATION_LINK_MESSAGE}</AuthFormError>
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
