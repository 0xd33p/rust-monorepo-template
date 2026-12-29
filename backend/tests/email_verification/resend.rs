use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        assert_no_new_mail, backdate_verification_token, hash_token, register_with_mail,
        setup_with_mail, token_from_message,
    },
};

#[sqlx::test]
async fn resend_returns_204_without_mail_for_unknown_and_verified_emails(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (registered, _, token) =
        register_with_mail(&app, &mailer, "resend-known@example.com", 2).await;
    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(3), &token),
    )
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
    let attempts_before = mailer.attempts();
    let messages_before = mailer.messages().len();

    let unknown = common::send(
        &app,
        common::resend_verification_request_from(common::ip(4), "nobody@example.com"),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::NO_CONTENT);
    assert!(unknown.body.is_empty());
    assert!(unknown.set_cookies().is_empty());

    let already_verified = common::send(
        &app,
        common::resend_verification_request_from(common::ip(5), "  RESEND-KNOWN@Example.com  "),
    )
    .await;
    assert_eq!(already_verified.status, StatusCode::NO_CONTENT);
    assert!(already_verified.body.is_empty());
    assert!(already_verified.set_cookies().is_empty());
    assert_eq!(unknown.text(), already_verified.text());

    assert_no_new_mail(&mailer, attempts_before, messages_before).await;
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);
    let verified_at: Option<chrono::DateTime<chrono::Utc>> = sqlx::query_scalar(
        "select email_verified_at from users where email = 'resend-known@example.com'",
    )
    .fetch_one(&pool)
    .await
    .expect("verified user");
    assert!(verified_at.is_some());
    let me = common::send(
        &app,
        common::me_request(Some(&registered.session_cookie_pair())),
    )
    .await;
    assert_eq!(me.json()["email_verified"], true);
}

#[sqlx::test]
async fn resend_replaces_token_only_after_cooldown_boundary(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "resend-cooldown@example.com";
    let (_, user_id, first_token) = register_with_mail(&app, &mailer, email, 6).await;
    let first_hash = hash_token(&first_token);

    let suppressed = common::send(
        &app,
        common::resend_verification_request_from(common::ip(7), email),
    )
    .await;
    assert_eq!(suppressed.status, StatusCode::NO_CONTENT);
    assert!(suppressed.body.is_empty());
    assert_no_new_mail(&mailer, 1, 1).await;
    let stored_hash: Option<String> =
        sqlx::query_scalar("select token_hash from email_verification_tokens where user_id = $1")
            .bind(user_id)
            .fetch_optional(&pool)
            .await
            .expect("stored hash");
    assert_eq!(stored_hash.as_deref(), Some(first_hash.as_str()));

    backdate_verification_token(&pool, user_id, 59).await;
    let still_suppressed = common::send(
        &app,
        common::resend_verification_request_from(common::ip(8), email),
    )
    .await;
    assert_eq!(still_suppressed.status, StatusCode::NO_CONTENT);
    assert_no_new_mail(&mailer, 1, 1).await;
    let stored_hash: Option<String> =
        sqlx::query_scalar("select token_hash from email_verification_tokens where user_id = $1")
            .bind(user_id)
            .fetch_optional(&pool)
            .await
            .expect("stored hash within cooldown");
    assert_eq!(stored_hash.as_deref(), Some(first_hash.as_str()));

    backdate_verification_token(&pool, user_id, 61).await;
    let sent = common::send(
        &app,
        common::resend_verification_request_from(common::ip(9), "  RESEND-COOLDOWN@example.com "),
    )
    .await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    assert!(sent.body.is_empty());
    let messages = mailer.wait_for_messages(2).await;
    assert_eq!(messages.len(), 2);
    let second_token = token_from_message(messages.last().expect("resent verification message"));
    assert_ne!(second_token, first_token);

    let row_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(row_count, 1);
    let (stored_hash, created_at, expires_at): (
        String,
        chrono::DateTime<chrono::Utc>,
        chrono::DateTime<chrono::Utc>,
    ) = sqlx::query_as(
        "select token_hash, created_at, expires_at from email_verification_tokens where user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .expect("replaced token");
    assert_eq!(stored_hash, hash_token(&second_token));
    assert_eq!((expires_at - created_at).num_seconds(), 86400);
    let old_hash_count: i64 =
        sqlx::query_scalar("select count(*) from email_verification_tokens where token_hash = $1")
            .bind(&first_hash)
            .fetch_one(&pool)
            .await
            .expect("old hash count");
    assert_eq!(old_hash_count, 0);

    let superseded = common::send(
        &app,
        common::verify_email_request_from(common::ip(10), &first_token),
    )
    .await;
    crate::support::assert_invalid_verification_token(&superseded);
    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(11), &second_token),
    )
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
}
