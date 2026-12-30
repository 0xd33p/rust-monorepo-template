export const templateFixtureFiles: Record<string, string> = {
  'backend/src/product/mod.rs': `use axum::Router;

use crate::state::AppState;

mod database_operation;
mod notes;
mod permission;

pub use database_operation::ProductDatabaseOperation;
pub use permission::{NotesCreate, NotesDelete, NotesRead, ProductPermission};

pub fn routes() -> Router<AppState> {
    Router::new().merge(notes::routes())
}
`,
  'backend/src/product/permission.rs': `use crate::features::rbac::{Permission as CombinedPermission, RequiredPermission};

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
`,
  'backend/src/product/database_operation.rs': `#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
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
`,
  'backend/src/product/notes/mod.rs': 'pub fn routes() {}\n',
  'backend/tests/product/main.rs': `mod access;
#[path = "../common/mod.rs"]
mod common;
mod create;
mod delete;
mod list;
mod ownership;
mod permissions;
mod schema;
mod security;
mod support;
`,
  'frontend/src/product/index.ts': `import { defineProductModule } from '../routing'
import NotesPage from './notes/NotesPage'

export const product = defineProductModule({
  name: 'Sổ ghi chú',
  pageTitle: 'Sổ ghi chú',
  logo: '/logo-square-light.svg',
  homePath: '/notes',
  permissionLabels: {
    'notes:create': 'Tạo ghi chú',
    'notes:read': 'Xem ghi chú',
    'notes:update': 'Sửa ghi chú',
    'notes:delete': 'Xóa ghi chú',
  },
  authCopy: {
    loginDescription:
      'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.',
    registerDescription:
      'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
  },
  routes: [{ path: '/notes', label: 'Ghi chú', component: NotesPage }],
})
`,
  'frontend/src/product/notes/NotesPage.tsx':
    'export default function NotesPage() { return null }\n',
  'acceptance/product/config.ts': `import { messages as templateMessages } from '../config'

export {
  acceptancePassword,
  baseUrl,
  desktopViewport,
  viewports,
  type Viewport,
} from '../config'

export const productConfig = {
  name: 'Sổ ghi chú',
  pageTitle: 'Sổ ghi chú',
  logo: '/logo-square-light.svg',
  homePath: '/notes',
  homeLinkLabel: 'Về Sổ ghi chú',
  routeLabels: {
    '/notes': 'Ghi chú',
  },
  permissionCodes: [
    'notes:create',
    'notes:delete',
    'notes:read',
    'notes:update',
  ],
  permissionLabels: {
    'notes:create': 'Tạo ghi chú',
    'notes:read': 'Xem ghi chú',
    'notes:update': 'Sửa ghi chú',
    'notes:delete': 'Xóa ghi chú',
  },
  authCopy: {
    loginDescription:
      'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.',
    registerDescription:
      'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
  },
} as const

export const messages = {
  ...templateMessages,
  notesNavLabel: 'Ghi chú',
} as const
`,
  'acceptance/config.ts': `export const acceptancePassword = 'acceptance password 2026'
export const baseUrl = 'http://127.0.0.1:5173'
export const desktopViewport = { width: 1440, height: 900 } as const
export const viewports = [{ label: '1440', ...desktopViewport }] as const
export type Viewport = (typeof viewports)[number]
export const messages = { templateMessage: 'x' } as const
`,
  'backend/migrations/20261227000003_create_notes.sql':
    'create table notes (id uuid primary key);\n',
  'backend/migrations/20261229184000_add_email_verification.sql':
    'alter table users add column email_verified_at timestamptz;\n',
}
