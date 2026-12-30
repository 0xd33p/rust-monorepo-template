import { Suspense, use, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { User } from '../../api/auth'
import { isUnauthorized } from '../../api/client'
import { genericApiErrorMessage } from '../../api/messages'
import { useProduct } from '../../productContext'
import type { ProductRouteProps } from '../../routing'
import { fetchNotes, type Note } from './api'
import NotesScreen from './NotesScreen'

type NotesResult =
  | { status: 'ready'; notes: Note[] }
  | { status: 'error'; message: string }
  | { status: 'expired' }

const inFlightNotes = new Map<string, Promise<NotesResult>>()

function loadNotes(userId: string): Promise<NotesResult> {
  const pending = inFlightNotes.get(userId)
  if (pending) {
    return pending
  }
  const request = fetchNotes()
    .then((notes): NotesResult => ({ status: 'ready', notes }))
    .catch((error: unknown): NotesResult => {
      if (isUnauthorized(error)) {
        return { status: 'expired' }
      }
      return { status: 'error', message: genericApiErrorMessage(error) }
    })
    .finally(() => {
      inFlightNotes.delete(userId)
    })
  inFlightNotes.set(userId, request)
  return request
}

function startNotesLoad(
  userId: string,
  onSessionExpired: () => void,
): Promise<NotesResult> {
  return loadNotes(userId).then((result) => {
    if (result.status === 'expired') {
      onSessionExpired()
    }
    return result
  })
}

function NotesLoading() {
  return (
    <div
      className="mx-auto flex w-full max-w-[1180px] flex-col gap-4"
      aria-busy="true"
    >
      <p role="status" className="text-sm text-muted-foreground">
        Đang tải ghi chú…
      </p>
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

interface NotesContentProps {
  promise: Promise<NotesResult>
  onRetry: () => void
  onSessionExpired: () => void
}

function NotesContent({
  promise,
  onRetry,
  onSessionExpired,
}: NotesContentProps) {
  const result = use(promise)
  if (result.status === 'ready') {
    return (
      <NotesScreen
        initialNotes={result.notes}
        onSessionExpired={onSessionExpired}
      />
    )
  }
  if (result.status === 'expired') {
    return <NotesLoading />
  }
  return (
    <section
      aria-labelledby="notes-error-title"
      className="mx-auto w-full max-w-2xl"
    >
      <Card>
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Ghi chú
          </p>
          <CardTitle id="notes-error-title" role="heading" aria-level={1}>
            Không thể tải ghi chú
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertDescription>{result.message}</AlertDescription>
          </Alert>
          <div>
            <Button type="button" onClick={onRetry}>
              Thử lại
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}

interface NotesWithDataProps {
  user: User
  onSessionExpired: () => void
}

function NotesWithData({ user, onSessionExpired }: NotesWithDataProps) {
  const [promise, setPromise] = useState(() =>
    startNotesLoad(user.id, onSessionExpired),
  )
  return (
    <Suspense fallback={<NotesLoading />}>
      <NotesContent
        promise={promise}
        onRetry={() => setPromise(startNotesLoad(user.id, onSessionExpired))}
        onSessionExpired={onSessionExpired}
      />
    </Suspense>
  )
}

function NotesNoAccess() {
  const product = useProduct()
  return (
    <section
      aria-labelledby="no-notes-access"
      className="mx-auto w-full max-w-2xl"
    >
      <Card>
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Quyền truy cập
          </p>
          <CardTitle id="no-notes-access" role="heading" aria-level={1}>
            Tài khoản của bạn không có quyền sử dụng {product.name}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CardDescription>
            Hãy liên hệ quản trị viên để được cấp quyền ghi chú phù hợp.
          </CardDescription>
        </CardContent>
      </Card>
    </section>
  )
}

export default function NotesPage({ user, onSessionExpired }: ProductRouteProps) {
  const canReadNotes = user.permissions.includes('notes:read')
  return canReadNotes ? (
    <NotesWithData user={user} onSessionExpired={onSessionExpired} />
  ) : (
    <NotesNoAccess />
  )
}
