use axum::Router;

use crate::state::AppState;

mod notes;
mod permission;

pub use permission::{NotesCreate, NotesDelete, NotesRead, ProductPermission};

pub fn routes() -> Router<AppState> {
    Router::new().merge(notes::routes())
}
