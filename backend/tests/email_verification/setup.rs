use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{common, support::setup_with_mail};

#[sqlx::test]
async fn setup_created_admin_is_verified_from_the_start_and_sends_no_mail(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;

    let response = common::send(
        &app,
        common::setup_api::admin_request("verified-admin@example.com", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    assert_eq!(body["email"], "verified-admin@example.com");
    assert_eq!(body["email_verified"], true);
    let admin_id = Uuid::parse_str(body["id"].as_str().expect("admin id")).expect("UUID");
    let cookie = response.session_cookie_pair();

    let verified_at: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(admin_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_some());
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);

    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email_verified"], true);

    tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    assert_eq!(mailer.attempts(), 0);
    assert!(mailer.messages().is_empty());
}
