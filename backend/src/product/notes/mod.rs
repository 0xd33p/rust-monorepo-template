use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{delete, get},
};
use serde::Deserialize;
use uuid::Uuid;

use crate::{
    error::AppError,
    extract::ApiJson,
    features::rbac::PermissionUser,
    product::{NotesCreate, NotesDelete, NotesRead, ProductDatabaseOperation},
    state::AppState,
};

mod note;
mod validation;

use note::{NoteResponse, delete_for_owner, insert, list_for_owner};

#[derive(Deserialize)]
struct CreateNoteRequest {
    title: String,
    body: String,
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/notes", get(list).post(create))
        .route("/notes/{id}", delete(remove))
}

async fn create(
    permission: PermissionUser<NotesCreate>,
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<CreateNoteRequest>,
) -> Result<(StatusCode, Json<NoteResponse>), AppError> {
    let user_id = permission.into_user_id();
    let valid =
        validation::validate(payload.title, payload.body).map_err(AppError::validation_error)?;
    let note = state
        .monitoring
        .time_database_operation(
            ProductDatabaseOperation::NotesCreate,
            insert(&state.pool, user_id, &valid.title, &valid.body),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to create note");
            AppError::internal()
        })?;
    Ok((StatusCode::CREATED, Json(note.into())))
}

async fn list(
    permission: PermissionUser<NotesRead>,
    State(state): State<AppState>,
) -> Result<Json<Vec<NoteResponse>>, AppError> {
    let user_id = permission.into_user_id();
    let notes = state
        .monitoring
        .time_database_operation(
            ProductDatabaseOperation::NotesList,
            list_for_owner(&state.pool, user_id),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to list notes");
            AppError::internal()
        })?;
    Ok(Json(notes.into_iter().map(NoteResponse::from).collect()))
}

async fn remove(
    permission: PermissionUser<NotesDelete>,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let user_id = permission.into_user_id();
    let id = Uuid::parse_str(&id).map_err(|_| AppError::bad_request())?;
    let deleted = state
        .monitoring
        .time_database_operation(
            ProductDatabaseOperation::NotesDelete,
            delete_for_owner(&state.pool, id, user_id),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to delete note");
            AppError::internal()
        })?;
    if deleted.is_none() {
        return Err(AppError::not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}
