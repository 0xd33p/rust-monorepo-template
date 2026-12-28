import { ApiError, apiFetch, isRecord, readApiError } from '../../api/client'

export interface Note {
  id: string
  title: string
  body: string
  created_at: string
}

export interface CreateNoteInput {
  title: string
  body: string
}

function parseNote(body: unknown, status: number): Note {
  if (
    isRecord(body) &&
    typeof body.id === 'string' &&
    typeof body.title === 'string' &&
    typeof body.body === 'string' &&
    typeof body.created_at === 'string'
  ) {
    return {
      id: body.id,
      title: body.title,
      body: body.body,
      created_at: body.created_at,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

export async function fetchNotes(): Promise<Note[]> {
  const response = await apiFetch('/api/notes')

  if (!response.ok) {
    throw await readApiError(response)
  }

  const body: unknown = await response.json()
  if (!Array.isArray(body)) {
    throw new ApiError(response.status, 'invalid_response')
  }
  return body.map((item) => parseNote(item, response.status))
}

export async function createNote(input: CreateNoteInput): Promise<Note> {
  const response = await apiFetch('/api/notes', {
    method: 'POST',
    csrf: true,
    body: JSON.stringify({
      title: input.title,
      body: input.body,
    }),
  })

  if (!response.ok) {
    throw await readApiError(response)
  }

  return parseNote(await response.json(), response.status)
}

export async function deleteNote(id: string): Promise<void> {
  const response = await apiFetch(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    csrf: true,
  })

  if (response.status === 204) {
    return
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
}
