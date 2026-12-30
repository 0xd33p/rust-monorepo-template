use std::{
    collections::HashMap,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::{
    extract::{ConnectInfo, Request, State},
    middleware::Next,
    response::Response,
};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{error::AppError, features::monitoring::AuthEvent, proxy::client_ip, state::AppState};

const MAX_TRACKED_IPS: usize = 10_000;

#[derive(Default)]
pub struct AuthIpLimiter {
    windows: Mutex<HashMap<IpAddr, Window>>,
}

struct Window {
    started_at: Instant,
    requests: u32,
}

impl AuthIpLimiter {
    pub fn allow(&self, ip: IpAddr, max_requests: u32, window: Duration) -> bool {
        let now = Instant::now();
        let mut windows = match self.windows.lock() {
            Ok(windows) => windows,
            Err(poisoned) => poisoned.into_inner(),
        };

        match windows.get_mut(&ip) {
            Some(entry) if now.duration_since(entry.started_at) < window => {
                if entry.requests >= max_requests {
                    return false;
                }
                entry.requests += 1;
                true
            }
            _ => {
                if !windows.contains_key(&ip) && windows.len() >= MAX_TRACKED_IPS {
                    windows.retain(|_, entry| now.duration_since(entry.started_at) < window);
                    if windows.len() >= MAX_TRACKED_IPS {
                        return false;
                    }
                }
                windows.insert(
                    ip,
                    Window {
                        started_at: now,
                        requests: 1,
                    },
                );
                true
            }
        }
    }
}

pub async fn limit_by_ip(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    let peer = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|connect_info| connect_info.0.ip())
        .unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
    let ip = client_ip(peer, request.headers(), &state.trusted_proxies);

    if !state.auth_ip_limiter.allow(
        ip,
        state.throttle.auth_ip_max_requests,
        state.throttle.auth_ip_window,
    ) {
        state.monitoring.record_auth_event(AuthEvent::RateLimited);
        return Err(AppError::rate_limited());
    }

    Ok(next.run(request).await)
}

pub async fn is_locked(pool: &PgPool, user_id: Uuid) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select exists(
            select 1
            from login_throttle
            where user_id = $1 and locked_until > now()
        ) as "locked!"
        "#,
        user_id
    )
    .fetch_one(pool)
    .await
}

pub async fn clear_failures<'e, E>(executor: E, user_id: Uuid) -> Result<(), sqlx::Error>
where
    E: sqlx::Executor<'e, Database = sqlx::Postgres>,
{
    sqlx::query!("delete from login_throttle where user_id = $1", user_id)
        .execute(executor)
        .await?;
    Ok(())
}

pub async fn record_failure(
    pool: &PgPool,
    user_id: Uuid,
    max_failures: u32,
    lockout: Duration,
) -> Result<(), sqlx::Error> {
    let max_failures = i32::try_from(max_failures).unwrap_or(i32::MAX);
    let lockout_millis = i64::try_from(lockout.as_millis()).unwrap_or(i64::MAX);

    sqlx::query!(
        r#"
        delete from login_throttle
        where user_id = $1 and locked_until is not null and locked_until <= now()
        "#,
        user_id
    )
    .execute(pool)
    .await?;

    sqlx::query!(
        r#"
        insert into login_throttle (user_id, failed_attempts, locked_until)
        values (
            $1,
            1,
            case
                when $2::integer <= 1
                then now() + ($3::bigint::double precision * interval '1 millisecond')
                else null
            end
        )
        on conflict (user_id) do update
        set failed_attempts = login_throttle.failed_attempts + 1,
            locked_until = case
                when login_throttle.failed_attempts + 1 >= $2::integer
                then now() + ($3::bigint::double precision * interval '1 millisecond')
                else login_throttle.locked_until
            end
        "#,
        user_id,
        max_failures,
        lockout_millis
    )
    .execute(pool)
    .await?;
    Ok(())
}
