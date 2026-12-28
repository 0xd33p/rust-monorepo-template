import { Button } from '@0xd33p/ui'
import { Suspense, use, useState } from 'react'
import type { User } from '../../api/auth'
import { isUnauthorized } from '../../api/client'
import { genericApiErrorMessage } from '../../api/messages'
import { useProduct } from '../../productContext'
import type { ProductRouteProps } from '../../routing'
import { fetchNotes, type Note } from './api'
import NotesScreen from './NotesScreen'
import NotesShell from './NotesShell'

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
    <main className="notes-main">
      <p className="shell-loading" role="status">
        Đang tải ghi chú…
      </p>
    </main>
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
    <main className="notes-main">
      <section className="notes-panel" aria-labelledby="notes-error-title">
        <div className="panel-heading">
          <p className="eyebrow">Ghi chú</p>
          <h1 id="notes-error-title">Không thể tải ghi chú</h1>
        </div>
        <p className="form-error" role="alert">
          {result.message}
        </p>
        <div>
          <Button type="button" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      </section>
    </main>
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
    <main className="notes-main">
      <section className="notes-panel" aria-labelledby="no-notes-access">
        <div className="panel-heading">
          <p className="eyebrow">Quyền truy cập</p>
          <h1 id="no-notes-access">
            Tài khoản của bạn không có quyền sử dụng {product.name}
          </h1>
        </div>
        <p className="lede">
          Hãy liên hệ quản trị viên để được cấp quyền ghi chú phù hợp.
        </p>
      </section>
    </main>
  )
}

export default function NotesPage({
  user,
  onSignedOut,
  onSessionExpired,
}: ProductRouteProps) {
  const canReadNotes = user.permissions.includes('notes:read')
  return (
    <NotesShell
      user={user}
      onSignedOut={onSignedOut}
      onSessionExpired={onSessionExpired}
    >
      {canReadNotes ? (
        <NotesWithData user={user} onSessionExpired={onSessionExpired} />
      ) : (
        <NotesNoAccess />
      )}
    </NotesShell>
  )
}
