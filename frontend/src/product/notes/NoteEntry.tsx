import { Button } from '@0xd33p/ui'
import { useState } from 'react'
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
    <li className="note-entry">
      <div className="note-entry-header">
        <h3>{note.title}</h3>
        {createdLabel && (
          <time dateTime={note.created_at}>{createdLabel}</time>
        )}
      </div>

      {note.body && <p className="note-body">{note.body}</p>}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      <div className="note-actions">
        {confirming ? (
          <>
            <span className="confirm-label">Xóa ghi chú này?</span>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleConfirm}
              loading={deleting}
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
    </li>
  )
}
