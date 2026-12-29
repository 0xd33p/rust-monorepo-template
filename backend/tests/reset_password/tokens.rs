use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{assert_invalid_token_response, register_user, request_reset_token, setup_with_mail},
};

#[sqlx::test]
async fn reset_rejects_malformed_unknown_expired_and_used_tokens(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-tokens@example.com";
    let user_id = register_user(&app, email).await;
    let new_password = "Reset Token Password 2026!";

    for (index, token) in [
        "",
        "short",
        "not a valid token!",
        "a".repeat(42).as_str(),
        "z".repeat(43).as_str(),
    ]
    .into_iter()
    .enumerate()
    {
        let response = common::send(
            &app,
            common::reset_password_request_from(common::ip(10 + index as u8), token, new_password),
        )
        .await;
        assert_invalid_token_response(&response);
        assert!(response.set_cookies().is_empty());
    }

    let token = request_reset_token(&app, &mailer, email, 20).await;
    sqlx::query(
        r#"
        update password_reset_tokens
        set created_at = now() - interval '2 minutes',
            expires_at = now() - interval '1 minute'
        where user_id = $1
        "#,
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("expire reset token");
    let expired = common::send(
        &app,
        common::reset_password_request_from(common::ip(21), &token, new_password),
    )
    .await;
    assert_invalid_token_response(&expired);

    let fresh_token = request_reset_token(&app, &mailer, email, 22).await;
    assert_ne!(fresh_token, token);
    let success = common::send(
        &app,
        common::reset_password_request_from(common::ip(23), &fresh_token, new_password),
    )
    .await;
    assert_eq!(success.status, StatusCode::NO_CONTENT);
    assert!(success.body.is_empty());
    assert!(success.set_cookies().is_empty());

    let replay = common::send(
        &app,
        common::reset_password_request_from(common::ip(24), &fresh_token, new_password),
    )
    .await;
    assert_invalid_token_response(&replay);
}

#[sqlx::test]
async fn newer_reset_link_replaces_the_previous_token(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-replaced@example.com";
    let user_id = register_user(&app, email).await;
    let first_token = request_reset_token(&app, &mailer, email, 50).await;
    let new_password = "Replacement Reset Password 2026!";

    sqlx::query(
        "update password_reset_tokens set created_at = created_at - interval '2 minutes' where user_id = $1",
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("backdate reset token");
    let second_token = request_reset_token(&app, &mailer, email, 51).await;
    assert_ne!(first_token, second_token);

    let superseded = common::send(
        &app,
        common::reset_password_request_from(common::ip(52), &first_token, new_password),
    )
    .await;
    assert_invalid_token_response(&superseded);

    let current = common::send(
        &app,
        common::reset_password_request_from(common::ip(53), &second_token, new_password),
    )
    .await;
    assert_eq!(current.status, StatusCode::NO_CONTENT);
}

#[sqlx::test]
async fn concurrent_reset_consumes_the_token_once(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-concurrent@example.com";
    let user_id = register_user(&app, email).await;
    let token = request_reset_token(&app, &mailer, email, 90).await;
    let new_password = "Concurrent Reset Password 2026!";

    let (first, second) = tokio::join!(
        common::send(
            &app,
            common::reset_password_request_from(common::ip(91), &token, new_password),
        ),
        common::send(
            &app,
            common::reset_password_request_from(common::ip(92), &token, new_password),
        ),
    );
    let mut statuses = [first.status, second.status];
    statuses.sort_by_key(|status| status.as_u16());
    assert_eq!(statuses, [StatusCode::NO_CONTENT, StatusCode::BAD_REQUEST]);
    let rejected = if first.status == StatusCode::BAD_REQUEST {
        &first
    } else {
        &second
    };
    assert_invalid_token_response(rejected);

    let token_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("token count");
    assert_eq!(token_count, 0);
    let login = common::send(
        &app,
        common::login_request_from(common::ip(93), email, new_password),
    )
    .await;
    assert_eq!(login.status, StatusCode::OK);
}
