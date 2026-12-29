use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        assert_invalid_verification_token, assert_validation_token_error, register_with_mail,
        setup_with_mail,
    },
};

#[sqlx::test]
async fn verification_without_session_sets_verified_and_consumes_token(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (_, user_id, token) =
        register_with_mail(&app, &mailer, "verify-anonymous@example.com", 2).await;

    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(3), &token),
    )
    .await;

    assert_eq!(verified.status, StatusCode::NO_CONTENT);
    assert!(verified.body.is_empty());
    assert!(verified.set_cookies().is_empty());
    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_some());
    let token_count: i64 =
        sqlx::query_scalar("select count(*) from email_verification_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("token count");
    assert_eq!(token_count, 0);

    let login = common::send(
        &app,
        common::login_request_from(
            common::ip(4),
            "verify-anonymous@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(login.status, StatusCode::OK);
    assert_eq!(login.json()["email_verified"], true);
}

#[sqlx::test]
async fn verification_with_signed_in_session_keeps_session_and_me_reports_verified(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (registered, user_id, token) =
        register_with_mail(&app, &mailer, "verify-signed-in@example.com", 5).await;
    let cookie = registered.session_cookie_pair();

    let before = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(before.status, StatusCode::OK);
    assert_eq!(before.json()["email_verified"], false);

    let verified = common::send(
        &app,
        common::verify_email_request_with_cookie(&token, Some(&cookie)),
    )
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
    assert!(verified.body.is_empty());

    let after = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(after.status, StatusCode::OK);
    assert_eq!(after.json()["email_verified"], true);
    assert_eq!(after.json()["email"], "verify-signed-in@example.com");

    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_some());
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);
}

#[sqlx::test]
async fn unverified_user_can_sign_in_and_login_reports_unverified(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (registered, _, _) = register_with_mail(&app, &mailer, "verify-login@example.com", 6).await;
    let cookie = registered.session_cookie_pair();
    let logout = common::send(&app, common::logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, StatusCode::NO_CONTENT);

    let login = common::send(
        &app,
        common::login_request_from(
            common::ip(7),
            "verify-login@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(login.status, StatusCode::OK);
    assert_eq!(login.json()["email_verified"], false);
    let login_cookie = login.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&login_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email_verified"], false);
}

#[sqlx::test]
async fn verify_rejects_missing_and_malformed_tokens_without_consuming_valid_token(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (_, user_id, token) =
        register_with_mail(&app, &mailer, "verify-validation@example.com", 8).await;

    for (index, body) in [
        "{}".to_owned(),
        serde_json::json!({ "token": null }).to_string(),
        serde_json::json!({ "token": 123 }).to_string(),
        serde_json::json!({ "token": "" }).to_string(),
        serde_json::json!({ "token": "short" }).to_string(),
        serde_json::json!({ "token": "not a valid token!" }).to_string(),
        serde_json::json!({ "token": "a".repeat(42) }).to_string(),
    ]
    .into_iter()
    .enumerate()
    {
        let response = common::send(
            &app,
            common::verify_email_body_request_from(common::ip(20 + index as u8), body),
        )
        .await;
        assert_validation_token_error(&response);
    }

    let malformed_json = common::send(&app, common::verify_email_body_request("{\"token\":")).await;
    assert_eq!(malformed_json.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed_json.json()["error"]["code"], "bad_request");

    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_none());

    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(30), &token),
    )
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
}

#[sqlx::test]
async fn verify_rejects_expired_unknown_and_used_tokens_without_changing_users(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;

    let (_, expired_user, expired_token) =
        register_with_mail(&app, &mailer, "verify-expired@example.com", 10).await;
    sqlx::query(
        r#"
        update email_verification_tokens
        set created_at = now() - interval '25 hours',
            expires_at = now() - interval '1 hour'
        where user_id = $1
        "#,
    )
    .bind(expired_user)
    .execute(&pool)
    .await
    .expect("expire verification token");
    let expired = common::send(
        &app,
        common::verify_email_request_from(common::ip(11), &expired_token),
    )
    .await;
    assert_invalid_verification_token(&expired);
    let expired_verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(expired_user)
            .fetch_one(&pool)
            .await
            .expect("expired user verification");
    assert!(expired_verified_at.is_none());

    let unknown = common::send(
        &app,
        common::verify_email_request_from(common::ip(12), &"A".repeat(43)),
    )
    .await;
    assert_invalid_verification_token(&unknown);

    let (_, fresh_user, fresh_token) =
        register_with_mail(&app, &mailer, "verify-fresh@example.com", 13).await;
    let first = common::send(
        &app,
        common::verify_email_request_from(common::ip(14), &fresh_token),
    )
    .await;
    assert_eq!(first.status, StatusCode::NO_CONTENT);
    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(fresh_user)
            .fetch_one(&pool)
            .await
            .expect("fresh user verified_at");
    let verified_at = verified_at.expect("verified timestamp");
    tokio::time::sleep(std::time::Duration::from_millis(20)).await;

    let replay = common::send(
        &app,
        common::verify_email_request_from(common::ip(15), &fresh_token),
    )
    .await;
    assert_invalid_verification_token(&replay);
    let after_replay: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(fresh_user)
            .fetch_one(&pool)
            .await
            .expect("verified_at after replay");
    assert_eq!(after_replay, Some(verified_at));

    let verified_count: i64 =
        sqlx::query_scalar("select count(*) from users where email_verified_at is not null")
            .fetch_one(&pool)
            .await
            .expect("verified user count");
    assert_eq!(verified_count, 1);
}

#[sqlx::test]
async fn concurrent_verification_consumes_the_token_once(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let (_, user_id, token) =
        register_with_mail(&app, &mailer, "verify-concurrent@example.com", 16).await;

    let (first, second) = tokio::join!(
        common::send(
            &app,
            common::verify_email_request_from(common::ip(17), &token),
        ),
        common::send(
            &app,
            common::verify_email_request_from(common::ip(18), &token),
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
    assert_invalid_verification_token(rejected);

    let token_count: i64 =
        sqlx::query_scalar("select count(*) from email_verification_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("token count");
    assert_eq!(token_count, 0);
    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_some());
}
