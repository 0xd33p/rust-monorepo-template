import type { Note } from './api'
import NoteEntry from './NoteEntry'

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
      <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6">
        <h3 className="text-base font-medium">Chưa có ghi chú nào</h3>
        <p className="text-sm text-muted-foreground">
          Hãy tạo ghi chú đầu tiên bằng biểu mẫu tạo ghi chú.
        </p>
      </div>
    )
  }

  return (
    <ul
      className="flex list-none flex-col gap-3 p-0"
      aria-label="Danh sách ghi chú"
    >
      {notes.map((note) => (
        <NoteEntry
          key={note.id}
          note={note}
          onDeleted={onDeleted}
          onSessionExpired={onSessionExpired}
        />
      ))}
    </ul>
  )
}
