use crate::features::rbac::{Permission as CombinedPermission, RequiredPermission};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ProductPermission {
    NotesCreate,
    NotesRead,
    NotesUpdate,
    NotesDelete,
}

impl ProductPermission {
    pub const ALL: [Self; 4] = [
        Self::NotesCreate,
        Self::NotesRead,
        Self::NotesUpdate,
        Self::NotesDelete,
    ];

    pub const fn code(self) -> &'static str {
        match self {
            Self::NotesCreate => "notes:create",
            Self::NotesRead => "notes:read",
            Self::NotesUpdate => "notes:update",
            Self::NotesDelete => "notes:delete",
        }
    }
}

pub struct NotesCreate;

impl RequiredPermission for NotesCreate {
    const PERMISSION: CombinedPermission =
        CombinedPermission::Product(ProductPermission::NotesCreate);
}

pub struct NotesRead;

impl RequiredPermission for NotesRead {
    const PERMISSION: CombinedPermission =
        CombinedPermission::Product(ProductPermission::NotesRead);
}

pub struct NotesDelete;

impl RequiredPermission for NotesDelete {
    const PERMISSION: CombinedPermission =
        CombinedPermission::Product(ProductPermission::NotesDelete);
}
