use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{hash_token, register_user, request_reset_token, setup_with_mail},
};

#[sqlx::test]
async fn reset_validates_password_policy_before_consuming_the_token(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-policy@example.com";
    let user_id = register_user(&app, email).await;
    let token = request_reset_token(&app, &mailer, email, 20).await;
    let stored_hash = hash_token(&token);

    let overlong = format!("{}Z9!", "n".repeat(126));
    for (index, weak) in ["short", "passwordpassword", overlong.as_str()]
        .into_iter()
        .enumerate()
    {
        let response = common::send(
            &app,
            common::reset_password_request_from(common::ip(30 + index as u8), &token, weak),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY);
        let body = response.json();
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], "new_password");
        assert!(response.set_cookies().is_empty());
    }

    let malformed = common::send(
        &app,
        common::reset_password_request_from(common::ip(40), "short", "short"),
    )
    .await;
    assert_eq!(malformed.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(malformed.json()["error"]["field"], "new_password");

    let remaining_hash: Option<String> =
        sqlx::query_scalar("select token_hash from password_reset_tokens where user_id = $1")
            .bind(user_id)
            .fetch_optional(&pool)
            .await
            .expect("remaining token hash");
    assert_eq!(remaining_hash.as_deref(), Some(stored_hash.as_str()));
    let still_valid: bool = sqlx::query_scalar(
        "select exists(select 1 from password_reset_tokens where user_id = $1 and expires_at > now())",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .expect("token validity");
    assert!(still_valid);

    let success = common::send(
        &app,
        common::reset_password_request_from(common::ip(41), &token, "Correct New Password 2026!"),
    )
    .await;
    assert_eq!(success.status, StatusCode::NO_CONTENT);
}
