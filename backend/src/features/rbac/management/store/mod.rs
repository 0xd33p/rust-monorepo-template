mod catalogue;
mod mutations;

use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

pub use catalogue::{list_permissions, list_roles};
pub use mutations::{create_role, delete_role, update_role};

use super::super::Permission;
use crate::features::auth::is_unique_violation;

#[derive(Serialize)]
pub struct PermissionEntry {
    pub code: String,
    pub description: String,
}

#[derive(Serialize)]
pub struct Role {
    pub id: Uuid,
    pub key: Option<String>,
    pub name: String,
    pub permissions: Vec<String>,
    pub created_at: DateTime<Utc>,
}

pub struct RoleUpdate {
    pub role: Role,
    pub previous_name: String,
    pub previous_permissions: Vec<String>,
}

pub struct DeletedRole {
    pub id: Uuid,
    pub name: String,
    pub permissions: Vec<String>,
}

pub enum RoleError {
    Database(sqlx::Error),
    NotFound,
    BuiltinRole,
    InUse,
    NameTaken,
    ProtectedOwner,
    LastAdminRequired,
}

impl From<sqlx::Error> for RoleError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl RoleError {
    pub fn is_database_error(&self) -> bool {
        matches!(self, Self::Database(_))
    }
}

struct RoleRow {
    id: Uuid,
    key: Option<String>,
    name: String,
    created_at: DateTime<Utc>,
}

struct GrantRow {
    role_id: Uuid,
    permission_code: String,
}

fn role_from_row(row: RoleRow, permissions: Vec<String>) -> Role {
    Role {
        id: row.id,
        key: row.key,
        name: row.name,
        permissions,
        created_at: row.created_at,
    }
}

fn role_from_permissions(row: RoleRow, permissions: &[Permission]) -> Role {
    role_from_row(
        row,
        permissions
            .iter()
            .map(|permission| permission.code().to_owned())
            .collect(),
    )
}

fn map_unique_conflict<T>(result: Result<T, sqlx::Error>) -> Result<T, RoleError> {
    match result {
        Ok(value) => Ok(value),
        Err(error) if is_unique_violation(&error) => Err(RoleError::NameTaken),
        Err(error) => Err(error.into()),
    }
}
