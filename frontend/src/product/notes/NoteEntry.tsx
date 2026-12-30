import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { isUnauthorized } from '../../api/client'
import { deleteNote, type Note } from './api'
import { noteErrorMessage } from './messages'

interface NoteEntryProps {
  note: Note
  onDeleted: (id: string) => void
  onSessionExpired: () => void
}

function formatCreatedAt(value: string): string | null {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export default function NoteEntry({
  note,
  onDeleted,
  onSessionExpired,
}: NoteEntryProps) {
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const createdLabel = formatCreatedAt(note.created_at)

  function handleCancel() {
    if (deleting) {
      return
    }
    setConfirming(false)
    setError(null)
  }

  async function handleConfirm() {
    if (deleting) {
      return
    }

    setDeleting(true)
    setError(null)
    try {
      await deleteNote(note.id)
      onDeleted(note.id)
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(noteErrorMessage(failure).message)
      setDeleting(false)
    }
  }

  return (
    <li>
      <Card size="sm">
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-medium break-words">{note.title}</h3>
            {createdLabel && (
              <time
                dateTime={note.created_at}
                className="text-xs whitespace-nowrap text-muted-foreground"
              >
                {createdLabel}
              </time>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {note.body && (
            <p className="text-sm break-words whitespace-pre-wrap text-foreground/90">
              {note.body}
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Separator />
          <div className="flex flex-wrap items-center gap-2">
            {confirming ? (
              <>
                <span className="text-sm font-medium text-destructive">
                  Xóa ghi chú này?
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleConfirm}
                  disabled={deleting}
                  aria-busy={deleting ? true : undefined}
                >
                  {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleCancel}
                  disabled={deleting}
                >
                  Hủy
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConfirming(true)
                  setError(null)
                }}
              >
                Xóa
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </li>
  )
}
