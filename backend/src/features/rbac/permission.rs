#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Permission {
    NotesCreate,
    NotesRead,
    NotesUpdate,
    NotesDelete,
    RolesManage,
}

impl Permission {
    pub const ALL: [Self; 5] = [
        Self::NotesCreate,
        Self::NotesRead,
        Self::NotesUpdate,
        Self::NotesDelete,
        Self::RolesManage,
    ];

    pub const fn code(self) -> &'static str {
        match self {
            Self::NotesCreate => "notes:create",
            Self::NotesRead => "notes:read",
            Self::NotesUpdate => "notes:update",
            Self::NotesDelete => "notes:delete",
            Self::RolesManage => "roles:manage",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|permission| permission.code() == code)
    }
}
