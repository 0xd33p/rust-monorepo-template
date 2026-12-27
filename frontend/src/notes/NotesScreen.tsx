import { useState } from 'react'
import type { Note } from '../api/notes'
import NoteComposer from './NoteComposer'
import NoteList from './NoteList'
import './notes.css'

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
    <main className="notes-main">
      <div className="notes-layout">
        <section className="composer-panel" aria-labelledby="composer-title">
          <div className="panel-heading">
            <p className="eyebrow">Ghi chú mới</p>
            <h1 id="composer-title">Tạo ghi chú</h1>
          </div>
          <NoteComposer
            onCreated={handleCreated}
            onSessionExpired={onSessionExpired}
          />
        </section>

        <section className="notes-panel" aria-labelledby="notes-title">
          <div className="panel-heading notes-heading">
            <div>
              <p className="eyebrow">Đã lưu</p>
              <h2 id="notes-title">Danh sách ghi chú</h2>
            </div>
            <span className="note-count" aria-label={`${notes.length} ghi chú`}>
              {notes.length}
            </span>
          </div>
          <NoteList
            notes={notes}
            onDeleted={handleDeleted}
            onSessionExpired={onSessionExpired}
          />
        </section>
      </div>
    </main>
  )
}
