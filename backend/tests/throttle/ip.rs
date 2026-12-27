use std::time::Duration;

use axum::http::StatusCode;
use sqlx::PgPool;

use crate::{common, support};

#[sqlx::test]
async fn per_ip_auth_requests_are_limited_and_recover_after_window(pool: PgPool) {
    let config = support::throttle(3, Duration::from_millis(300), 100, Duration::from_secs(60));
    let app = common::setup_with_throttle(pool.clone(), config).await;

    let registered = common::send(
        &app,
        common::register_request_from(common::ip(9), "limited@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);

    let client_ip = common::ip(1);
    for _ in 0..3 {
        let response = common::send(&app, support::malformed_login_from(client_ip)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
        assert_eq!(response.json()["error"]["code"], "bad_request");
    }

    let limited = common::send(
        &app,
        common::login_request_from(client_ip, "nobody@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    let limited_body = limited.json();
    assert_eq!(limited_body["error"]["code"], "rate_limited");
    assert!(limited_body["error"].get("field").is_none());
    assert!(
        limited_body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
    assert!(limited.set_cookies().is_empty());

    let existing_limited = common::send(
        &app,
        common::login_request_from(client_ip, "limited@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(existing_limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(existing_limited.json(), limited_body);

    let register_limited = common::send(
        &app,
        common::register_request_from(client_ip, "new@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(register_limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(register_limited.json(), limited_body);

    let me_limited = common::send(&app, common::me_request_from(client_ip, None)).await;
    assert_eq!(me_limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(me_limited.json(), limited_body);

    let other_ip = common::send(
        &app,
        common::login_request_from(common::ip(2), "limited@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(other_ip.status, StatusCode::OK);

    tokio::time::sleep(Duration::from_millis(400)).await;
    let recovered = common::send(
        &app,
        common::login_request_from(client_ip, "limited@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(recovered.status, StatusCode::OK);
}
