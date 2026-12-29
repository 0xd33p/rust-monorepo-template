use std::time::Duration;

use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{hash_token, register_with_mail, setup_with_mail, token_from_message},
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

    tokio::time::sleep(Duration::from_millis(30)).await;
    assert_eq!(mailer.attempts(), attempts_before);
    assert_eq!(mailer.messages().len(), messages_before);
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
    tokio::time::sleep(Duration::from_millis(30)).await;
    assert_eq!(mailer.attempts(), 1);
    assert_eq!(
        mailer
            .messages_matching(CaptureMailer::is_verification_message)
            .len(),
        1
    );
    let stored_hash: String =
        sqlx::query_scalar("select token_hash from email_verification_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("stored hash");
    assert_eq!(stored_hash, first_hash);

    sqlx::query(
        "update email_verification_tokens set created_at = now() - interval '59 seconds' where user_id = $1",
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("backdate within cooldown");
    let still_suppressed = common::send(
        &app,
        common::resend_verification_request_from(common::ip(8), email),
    )
    .await;
    assert_eq!(still_suppressed.status, StatusCode::NO_CONTENT);
    tokio::time::sleep(Duration::from_millis(30)).await;
    assert_eq!(mailer.attempts(), 1);

    sqlx::query(
        "update email_verification_tokens set created_at = now() - interval '61 seconds' where user_id = $1",
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("backdate past cooldown");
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

#[sqlx::test]
async fn resend_validates_email_before_lookup_or_delivery(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    register_with_mail(&app, &mailer, "resend-validation@example.com", 12).await;
    let attempts_before = mailer.attempts();
    let overlong = format!("{}@example.com", "a".repeat(243));

    for (index, email) in [
        "",
        "not-an-email",
        "@example.com",
        "user@",
        "two@@example.com",
        "a b@example.com",
        overlong.as_str(),
    ]
    .into_iter()
    .enumerate()
    {
        let response = common::send(
            &app,
            common::resend_verification_request_from(common::ip(20 + index as u8), email),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY, "{email}");
        let body = response.json();
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], "email");
    }

    for body in [
        "{}".to_owned(),
        serde_json::json!({ "email": null }).to_string(),
        serde_json::json!({ "email": 123 }).to_string(),
        serde_json::json!({ "email": ["a@example.com"] }).to_string(),
    ] {
        let response = common::send(
            &app,
            common::resend_verification_body_request_from(common::ip(40), body),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(response.json()["error"]["code"], "validation_error");
        assert_eq!(response.json()["error"]["field"], "email");
    }

    let malformed_json = common::send(
        &app,
        common::resend_verification_body_request("{\"email\":"),
    )
    .await;
    assert_eq!(malformed_json.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed_json.json()["error"]["code"], "bad_request");

    tokio::time::sleep(Duration::from_millis(30)).await;
    assert_eq!(mailer.attempts(), attempts_before);
    assert_eq!(mailer.messages().len(), 1);
}

#[sqlx::test]
async fn resend_returns_503_before_lookup_when_smtp_is_unconfigured(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let email = "resend-no-smtp@example.com";
    let registered = common::send(
        &app,
        common::register_request_from(common::ip(42), email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);

    let invalid = common::send(
        &app,
        common::resend_verification_request_from(common::ip(43), "not-an-email"),
    )
    .await;
    assert_eq!(invalid.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid.json()["error"]["code"], "validation_error");
    assert_eq!(invalid.json()["error"]["field"], "email");

    for target in [email, "unknown-resend@example.com"] {
        let response = common::send(
            &app,
            common::resend_verification_request_from(common::ip(44), target),
        )
        .await;
        let body = response.json();
        assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body["error"]["code"], "service_unavailable");
        assert!(body["error"].get("field").is_none());
        assert!(
            !body["error"]["message"]
                .as_str()
                .unwrap_or_default()
                .is_empty()
        );
    }

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    let lookup_count = metrics
        .lines()
        .find_map(|line| {
            line.strip_prefix(
                "database_operation_duration_seconds_count{operation=\"auth_user_lookup\"} ",
            )
        })
        .expect("auth_user_lookup operation metric");
    assert_eq!(
        lookup_count, "0",
        "SMTP-unset resend must not look up a User:\n{metrics}"
    );
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);
}

#[sqlx::test]
async fn resend_enforces_csrf_and_per_ip_throttle(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let throttle = app_backend::config::ThrottleConfig {
        auth_ip_max_requests: 2,
        auth_ip_window: Duration::from_secs(60),
        ..app_backend::config::ThrottleConfig::default()
    };
    let app = common::setup_with_throttle_and_mail(
        pool.clone(),
        throttle,
        Some(std::sync::Arc::new(mailer.clone())
            as std::sync::Arc<dyn app_backend::mail::MailSender>),
    )
    .await;

    let missing_csrf = axum::http::Request::builder()
        .method(axum::http::Method::POST)
        .uri("/api/auth/resend-verification")
        .header(axum::http::header::CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .body(axum::body::Body::from(
            serde_json::json!({ "email": "user@example.com" }).to_string(),
        ))
        .expect("valid request");
    let rejected = common::send(&app, missing_csrf).await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    for _ in 0..2 {
        let allowed = common::send(
            &app,
            common::resend_verification_request_from(common::ip(5), "user@example.com"),
        )
        .await;
        assert_eq!(allowed.status, StatusCode::NO_CONTENT);
    }
    let limited = common::send(
        &app,
        common::resend_verification_request_from(common::ip(5), "user@example.com"),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_ip = common::send(
        &app,
        common::resend_verification_request_from(common::ip(6), "user@example.com"),
    )
    .await;
    assert_eq!(other_ip.status, StatusCode::NO_CONTENT);
}
