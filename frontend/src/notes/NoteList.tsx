import type { Note } from '../api/notes'
import NoteItem from './NoteItem'
import './note-list.css'

interface NoteListProps {
  notes: Note[]
  onDeleted: (id: string) => void
  onSessionExpired: () => void
}

export default function NoteList({
  notes,
  onDeleted,
  onSessionExpired,
}: NoteListProps) {
  if (notes.length === 0) {
    return (
      <div className="empty-state">
        <h3>Chưa có ghi chú nào</h3>
        <p className="lede">
          Hãy tạo ghi chú đầu tiên bằng biểu mẫu tạo ghi chú.
        </p>
      </div>
    )
  }

  return (
    <ul className="notes-list">
      {notes.map((note) => (
        <NoteItem
          key={note.id}
          note={note}
          onDeleted={onDeleted}
          onSessionExpired={onSessionExpired}
        />
      ))}
    </ul>
  )
}
