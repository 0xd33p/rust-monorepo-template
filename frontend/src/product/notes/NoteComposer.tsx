import { useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { isUnauthorized } from '../../api/client'
import { createNote, type Note } from './api'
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
    <form onSubmit={handleSubmit} noValidate>
      <FieldGroup>
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <Field data-invalid={fieldErrors.title ? true : undefined}>
          <FieldLabel htmlFor="note-title">Tiêu đề</FieldLabel>
          <Input
            id="note-title"
            name="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            autoComplete="off"
            aria-invalid={fieldErrors.title ? true : undefined}
            aria-describedby={
              fieldErrors.title
                ? 'note-title-description note-title-error'
                : 'note-title-description'
            }
          />
          <FieldDescription id="note-title-description">
            Từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối.
          </FieldDescription>
          {fieldErrors.title && (
            <FieldError id="note-title-error">{fieldErrors.title}</FieldError>
          )}
        </Field>
        <Field data-invalid={fieldErrors.body ? true : undefined}>
          <FieldLabel htmlFor="note-body">Nội dung</FieldLabel>
          <Textarea
            id="note-body"
            name="body"
            rows={7}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-invalid={fieldErrors.body ? true : undefined}
            aria-describedby={
              fieldErrors.body
                ? 'note-body-description note-body-error'
                : 'note-body-description'
            }
          />
          <FieldDescription id="note-body-description">
            Tối đa 10.000 ký tự. Nội dung có thể để trống.
          </FieldDescription>
          {fieldErrors.body && (
            <FieldError id="note-body-error">{fieldErrors.body}</FieldError>
          )}
        </Field>
        <Field>
          <Button
            type="submit"
            disabled={submitting}
            aria-busy={submitting ? true : undefined}
          >
            {submitting ? 'Đang lưu…' : 'Tạo ghi chú'}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  )
}
