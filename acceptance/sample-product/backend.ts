import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function writeBackendProduct(root: string): Promise<void> {
  await writeFile(
    join(root, 'backend/src/product/mod.rs'),
    `use axum::Router;

use crate::state::AppState;

mod database_operation;
mod permission;
mod projects;

pub use database_operation::ProductDatabaseOperation;
pub use permission::{ProductPermission, ProjectsRead};

pub fn routes() -> Router<AppState> {
    Router::new().merge(projects::routes())
}
`,
  )
  await writeFile(
    join(root, 'backend/src/product/permission.rs'),
    `use crate::features::rbac::{Permission as CombinedPermission, RequiredPermission};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ProductPermission {
    ProjectsRead,
}

impl ProductPermission {
    pub const ALL: [Self; 1] = [Self::ProjectsRead];

    pub const fn code(self) -> &'static str {
        match self {
            Self::ProjectsRead => "projects:read",
        }
    }
}

pub struct ProjectsRead;

impl RequiredPermission for ProjectsRead {
    const PERMISSION: CombinedPermission =
        CombinedPermission::Product(ProductPermission::ProjectsRead);
}
`,
  )
  await writeFile(
    join(root, 'backend/src/product/database_operation.rs'),
    `#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ProductDatabaseOperation {
    ProjectsList,
}

impl ProductDatabaseOperation {
    pub const ALL: [Self; 1] = [Self::ProjectsList];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ProjectsList => "projects_list",
        }
    }
}
`,
  )
  await writeFile(
    join(root, 'backend/src/product/projects.rs'),
    `use axum::{Json, Router, extract::State, routing::get};
use serde_json::{Value, json};

use crate::{
    error::AppError,
    features::rbac::PermissionUser,
    product::{ProductDatabaseOperation, ProjectsRead},
    state::AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new().route("/projects", get(list_projects))
}

async fn list_projects(
    _permission: PermissionUser<ProjectsRead>,
    State(state): State<AppState>,
) -> Result<Json<Value>, AppError> {
    state
        .monitoring
        .time_database_operation(
            ProductDatabaseOperation::ProjectsList,
            sqlx::query("select 1").execute(&state.pool),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to list projects");
            AppError::internal()
        })?;
    Ok(Json(json!({ "projects": [] })))
}
`,
  )
}

export async function writeBackendMigrations(
  root: string,
  removalVersion: string,
  featureVersion: string,
  removalSql: string,
): Promise<void> {
  await writeFile(
    join(root, `backend/migrations/${removalVersion}_remove_notes.sql`),
    `${removalSql}\n`,
  )
  await writeFile(
    join(root, `backend/migrations/${featureVersion}_add_projects_permission.sql`),
    `insert into permissions (code, description)
values ('projects:read', 'Read projects');

insert into role_permissions (role_id, permission_code)
select id, 'projects:read' from roles where key in ('admin', 'member');
`,
  )
}
