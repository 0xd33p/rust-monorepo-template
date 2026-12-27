import { useState } from 'react'
import { isUnauthorized } from '../api/client'
import { deleteNote, type Note } from '../api/notes'
import { noteErrorMessage } from './messages'

interface NoteItemProps {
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

export default function NoteItem({
  note,
  onDeleted,
  onSessionExpired,
}: NoteItemProps) {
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
    <li className="note-item">
      <div className="note-item-header">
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
            <button
              type="button"
              className="danger-button"
              onClick={handleConfirm}
              disabled={deleting}
            >
              {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
            </button>
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={handleCancel}
              disabled={deleting}
            >
              Hủy
            </button>
          </>
        ) : (
          <button
            type="button"
            className="secondary-button compact-button"
            onClick={() => {
              setConfirming(true)
              setError(null)
            }}
          >
            Xóa
          </button>
        )}
      </div>
    </li>
  )
}
