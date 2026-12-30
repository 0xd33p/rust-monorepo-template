import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { productFeatureTestSource } from './feature-test'
import {
  assertMigrationOrder,
  migrationRelativePath,
  type ProductMigrationVersions,
} from './migrations'
import { notesRemovalMigrationPath } from './notes-removal'
import {
  doubleQuoted,
  productIdentifiers,
  singleQuoted,
  type ProductSpec,
} from './spec'
import { notesRemovalMigrationTestSource } from './migration-test'

function productModuleSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  return `use axum::Router;

use crate::state::AppState;

mod database_operation;
mod permission;
mod ${spec.slug};

pub use database_operation::ProductDatabaseOperation;
pub use permission::{ProductPermission, ${identifiers.permissionType}};

pub fn routes() -> Router<AppState> {
    Router::new().merge(${spec.slug}::routes())
}
`
}

export function productPermissionGuardSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  const inline = `    const PERMISSION: CombinedPermission = CombinedPermission::Product(ProductPermission::${identifiers.permissionType});`
  const permission =
    inline.length <= 100
      ? inline
      : `    const PERMISSION: CombinedPermission =\n        CombinedPermission::Product(ProductPermission::${identifiers.permissionType});`
  return `pub struct ${identifiers.permissionType};

impl RequiredPermission for ${identifiers.permissionType} {
${permission}
}
`
}

function productPermissionSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  return `use crate::features::rbac::{Permission as CombinedPermission, RequiredPermission};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ProductPermission {
    ${identifiers.permissionType},
}

impl ProductPermission {
    pub const ALL: [Self; 1] = [Self::${identifiers.permissionType}];

    pub const fn code(self) -> &'static str {
        match self {
            Self::${identifiers.permissionType} => ${doubleQuoted(spec.permissionCode)},
        }
    }
}

${productPermissionGuardSource(spec)}`
}

function productDatabaseOperationSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  return `#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ProductDatabaseOperation {
    ${identifiers.operationVariant},
}

impl ProductDatabaseOperation {
    pub const ALL: [Self; 1] = [Self::${identifiers.operationVariant}];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::${identifiers.operationVariant} => ${doubleQuoted(identifiers.operationName)},
        }
    }
}
`
}

export function productRoutesSource(spec: ProductSpec): string {
  const identifiers = productIdentifiers(spec)
  const productImports = [identifiers.permissionType, 'ProductDatabaseOperation'].sort()
  return `use axum::{Json, Router, extract::State, routing::get};
use serde_json::{Value, json};

use crate::{
    error::AppError,
    features::rbac::PermissionUser,
    product::{${productImports.join(', ')}},
    state::AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new().route(${doubleQuoted(spec.routePath)}, get(${identifiers.handlerName}))
}

async fn ${identifiers.handlerName}(
    _permission: PermissionUser<${identifiers.permissionType}>,
    State(state): State<AppState>,
) -> Result<Json<Value>, AppError> {
    state
        .monitoring
        .time_database_operation(
            ProductDatabaseOperation::${identifiers.operationVariant},
            sqlx::query("select 1").execute(&state.pool),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, ${doubleQuoted(`failed to list ${identifiers.slugWords}`)});
            AppError::internal()
        })?;
    Ok(Json(json!({ ${doubleQuoted(spec.slug)}: [] })))
}
`
}

export function productPermissionMigrationDescription(spec: ProductSpec): string {
  return `add_${spec.slug}_permission`
}

export function productPermissionMigrationSql(spec: ProductSpec): string {
  const code = singleQuoted(spec.permissionCode)
  const description = singleQuoted(spec.permissionDescription)
  return `insert into permissions (code, description)
values (${code}, ${description});

insert into role_permissions (role_id, permission_code)
select id, ${code} from roles where key in ('admin', 'member');
`
}

export async function writeBackendProduct(
  root: string,
  spec: ProductSpec,
): Promise<void> {
  const identifiers = productIdentifiers(spec)
  const productDir = join(root, 'backend', 'src', 'product')
  await mkdir(productDir, { recursive: true })
  await writeFile(
    join(productDir, 'mod.rs'),
    productModuleSource(spec),
  )
  await writeFile(
    join(productDir, 'permission.rs'),
    productPermissionSource(spec),
  )
  await writeFile(
    join(productDir, 'database_operation.rs'),
    productDatabaseOperationSource(spec),
  )
  await writeFile(
    join(productDir, identifiers.moduleFile),
    productRoutesSource(spec),
  )
}

export async function writeBackendMigrations(
  root: string,
  spec: ProductSpec,
  versions: ProductMigrationVersions,
  removalSql: string,
): Promise<void> {
  assertMigrationOrder(versions)
  const migrationsDir = join(root, 'backend', 'migrations')
  await mkdir(migrationsDir, { recursive: true })
  await writeFile(
    join(root, notesRemovalMigrationPath(versions.removalVersion)),
    `${removalSql}\n`,
  )
  const permissionPath = migrationRelativePath(
    versions.featureVersion,
    productPermissionMigrationDescription(spec),
  )
  await writeFile(
    join(root, permissionPath),
    productPermissionMigrationSql(spec),
  )
}

export async function writeBackendTests(
  root: string,
  spec: ProductSpec,
  templateVersion: string,
): Promise<void> {
  const testsDir = join(root, 'backend', 'tests', 'product')
  await mkdir(testsDir, { recursive: true })
  await writeFile(
    join(testsDir, 'main.rs'),
    `#[path = "../common/mod.rs"]
mod common;
mod feature;
mod migration;
`,
  )
  await writeFile(
    join(testsDir, 'feature.rs'),
    productFeatureTestSource(spec),
  )
  await writeFile(
    join(testsDir, 'migration.rs'),
    notesRemovalMigrationTestSource(spec, templateVersion),
  )
}
