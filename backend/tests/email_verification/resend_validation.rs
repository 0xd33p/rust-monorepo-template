use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{assert_no_new_mail, register_with_mail, setup_with_mail},
};

#[sqlx::test]
async fn resend_validates_email_before_lookup_or_delivery(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    register_with_mail(&app, &mailer, "resend-validation@example.com", 12).await;
    let attempts_before = mailer.attempts();
    let messages_before = mailer.messages().len();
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

    assert_no_new_mail(&mailer, attempts_before, messages_before).await;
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
