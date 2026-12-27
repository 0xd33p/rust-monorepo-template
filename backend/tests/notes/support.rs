use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub use crate::common::notes::{
    create_note_request, delete_note_request, list_notes_request as notes_request, note_payload,
};

pub struct NoteFixture {
    pub app: Router,
    pub pool: PgPool,
    pub cookie: String,
}

impl NoteFixture {
    pub async fn new(pool: PgPool, email: &str) -> Self {
        let app = common::setup(pool.clone()).await;
        let (_, cookie) = register(&app, email).await;
        Self { app, pool, cookie }
    }

    pub async fn create(&self, title: &str, body: &str) -> common::TestResponse {
        common::send(
            &self.app,
            create_note_request(Some(&self.cookie), note_payload(title, body)),
        )
        .await
    }
}

pub async fn register(app: &Router, email: &str) -> (Uuid, String) {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid user UUID");
    (user_id, response.session_cookie_pair())
}
