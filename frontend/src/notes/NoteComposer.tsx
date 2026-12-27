import { useState, type FormEvent } from 'react'
import { isUnauthorized } from '../api/client'
import { createNote, type Note } from '../api/notes'
import { noteErrorMessage } from './messages'

interface NoteComposerProps {
  onCreated: (note: Note) => void
  onSessionExpired: () => void
}

interface FieldErrors {
  title?: string
  body?: string
}

export default function NoteComposer({
  onCreated,
  onSessionExpired,
}: NoteComposerProps) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    setSubmitting(true)
    setFieldErrors({})
    setFormError(null)

    try {
      const note = await createNote({ title, body })
      setTitle('')
      setBody('')
      onCreated(note)
    } catch (error) {
      if (isUnauthorized(error)) {
        onSessionExpired()
        return
      }
      const mapped = noteErrorMessage(error)
      if (mapped.field === 'title') {
        setFieldErrors({ title: mapped.message })
      } else if (mapped.field === 'body') {
        setFieldErrors({ body: mapped.message })
      } else {
        setFormError(mapped.message)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const titleDescribedBy = fieldErrors.title
    ? 'note-title-hint note-title-error'
    : 'note-title-hint'
  const bodyDescribedBy = fieldErrors.body
    ? 'note-body-hint note-body-error'
    : 'note-body-hint'

  return (
    <form className="note-form" onSubmit={handleSubmit} noValidate>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}

      <div className="field">
        <label htmlFor="note-title">Tiêu đề</label>
        <input
          id="note-title"
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-invalid={fieldErrors.title ? true : undefined}
          aria-describedby={titleDescribedBy}
          autoComplete="off"
        />
        <p id="note-title-hint" className="field-hint">
          Từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối.
        </p>
        {fieldErrors.title && (
          <p id="note-title-error" className="field-error" role="alert">
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor="note-body">Nội dung</label>
        <textarea
          id="note-body"
          name="body"
          rows={7}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-invalid={fieldErrors.body ? true : undefined}
          aria-describedby={bodyDescribedBy}
        />
        <p id="note-body-hint" className="field-hint">
          Tối đa 10.000 ký tự. Nội dung có thể để trống.
        </p>
        {fieldErrors.body && (
          <p id="note-body-error" className="field-error" role="alert">
            {fieldErrors.body}
          </p>
        )}
      </div>

      <button className="primary-button" type="submit" disabled={submitting}>
        {submitting ? 'Đang lưu…' : 'Tạo ghi chú'}
      </button>
    </form>
  )
}
