#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ProductDatabaseOperation {
    NotesList,
    NotesCreate,
    NotesDelete,
}

impl ProductDatabaseOperation {
    pub const ALL: [Self; 3] = [Self::NotesList, Self::NotesCreate, Self::NotesDelete];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::NotesList => "notes_list",
            Self::NotesCreate => "notes_create",
            Self::NotesDelete => "notes_delete",
        }
    }
}
