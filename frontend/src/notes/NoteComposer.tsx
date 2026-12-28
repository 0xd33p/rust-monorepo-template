import { Button, Field, Input, Textarea } from '@0xd33p/ui'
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

  return (
    <form className="note-form" onSubmit={handleSubmit} noValidate>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}

      <Field
        id="note-title"
        label="Tiêu đề"
        description="Từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối."
        error={
          fieldErrors.title ? (
            <span role="alert">{fieldErrors.title}</span>
          ) : undefined
        }
      >
        <Input
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
        />
      </Field>

      <Field
        id="note-body"
        label="Nội dung"
        description="Tối đa 10.000 ký tự. Nội dung có thể để trống."
        error={
          fieldErrors.body ? (
            <span role="alert">{fieldErrors.body}</span>
          ) : undefined
        }
      >
        <Textarea
          name="body"
          rows={7}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>

      <Button type="submit" loading={submitting}>
        {submitting ? 'Đang lưu…' : 'Tạo ghi chú'}
      </Button>
    </form>
  )
}
