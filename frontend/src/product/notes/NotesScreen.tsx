import { useState } from 'react'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { Note } from './api'
import NoteComposer from './NoteComposer'
import NoteList from './NoteList'

interface NotesScreenProps {
  initialNotes: Note[]
  onSessionExpired: () => void
}

export default function NotesScreen({
  initialNotes,
  onSessionExpired,
}: NotesScreenProps) {
  const [notes, setNotes] = useState(initialNotes)

  function handleCreated(note: Note) {
    setNotes((current) => [note, ...current])
  }

  function handleDeleted(id: string) {
    setNotes((current) => current.filter((note) => note.id !== id))
  }

  return (
    <div className="mx-auto w-full max-w-[1180px]">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
        <section
          aria-labelledby="composer-title"
          className="lg:sticky lg:top-20"
        >
          <Card>
            <CardHeader>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Ghi chú mới
              </p>
              <CardTitle
                id="composer-title"
                role="heading"
                aria-level={1}
                className="text-2xl font-semibold"
              >
                Tạo ghi chú
              </CardTitle>
            </CardHeader>
            <CardContent>
              <NoteComposer
                onCreated={handleCreated}
                onSessionExpired={onSessionExpired}
              />
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="notes-title">
          <Card>
            <CardHeader>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Đã lưu
              </p>
              <CardTitle
                id="notes-title"
                role="heading"
                aria-level={2}
                className="text-xl font-semibold"
              >
                Danh sách ghi chú
              </CardTitle>
              <CardAction>
                <span
                  className="grid min-w-9 place-items-center rounded-full bg-muted px-2.5 py-1 text-sm font-medium text-muted-foreground"
                  aria-label={`${notes.length} ghi chú`}
                >
                  {notes.length}
                </span>
              </CardAction>
            </CardHeader>
            <CardContent>
              <NoteList
                notes={notes}
                onDeleted={handleDeleted}
                onSessionExpired={onSessionExpired}
              />
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  )
}
