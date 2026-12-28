use axum::Router;

use crate::state::AppState;

mod database_operation;
mod notes;
mod permission;

pub use database_operation::ProductDatabaseOperation;
pub use permission::{NotesCreate, NotesDelete, NotesRead, ProductPermission};

pub fn routes() -> Router<AppState> {
    Router::new().merge(notes::routes())
}
