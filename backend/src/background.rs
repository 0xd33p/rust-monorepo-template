use std::{
    fmt::Display,
    future::Future,
    time::{Duration, Instant},
};

use sqlx::PgPool;
use tokio::{
    task::JoinSet,
    time::{MissedTickBehavior, interval},
};
use tower_sessions::session_store::ExpiredDeletion;
use tower_sessions_sqlx_store::PostgresStore;

use crate::features::{
    auth::{email_verification, password_reset},
    monitoring::{Monitoring, TemplateDatabaseOperation},
};

pub const SESSION_CLEANUP_INTERVAL: Duration = Duration::from_secs(3600);

#[derive(Default)]
pub struct BackgroundTasks {
    tasks: JoinSet<()>,
}

impl BackgroundTasks {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn spawn<F>(&mut self, task: F)
    where
        F: Future<Output = ()> + Send + 'static,
    {
        self.tasks.spawn(task);
    }

    pub async fn abort_all(&mut self) {
        self.tasks.abort_all();
        while self.tasks.join_next().await.is_some() {}
    }
}

pub fn spawn_session_cleanup(
    tasks: &mut BackgroundTasks,
    pool: PgPool,
    monitoring: Monitoring,
    interval: Duration,
) {
    let period = interval.max(Duration::from_millis(1));
    tasks.spawn(async move {
        let mut ticker = tokio::time::interval(period);
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        ticker.tick().await;
        loop {
            ticker.tick().await;
            run_cleanup_cycle(&pool, &monitoring).await;
        }
    });
}

pub async fn run_cleanup_cycle(pool: &PgPool, monitoring: &Monitoring) {
    run_session_cleanup_cycle(monitoring, || async {
        let session_store = PostgresStore::new(pool.clone());
        let sessions = session_store
            .delete_expired()
            .await
            .map_err(|error| error.to_string());
        let tokens = password_reset::delete_expired_tokens(pool)
            .await
            .map_err(|error| error.to_string());
        let unverified_users =
            email_verification::delete_expired_unverified_users(pool, monitoring)
                .await
                .map_err(|error| error.to_string());
        sessions?;
        tokens?;
        unverified_users?;
        Ok::<(), String>(())
    })
    .await;
}

pub async fn run_session_cleanup_cycle<F, Fut, E>(monitoring: &Monitoring, cleanup: F)
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<(), E>>,
    E: Display,
{
    let started = Instant::now();
    let result = monitoring
        .time_database_operation(TemplateDatabaseOperation::SessionCleanup, cleanup())
        .await;
    let duration = started.elapsed();
    match result {
        Ok(()) => monitoring.record_session_cleanup_success(duration),
        Err(error) => {
            tracing::error!(error = %error, "session cleanup cycle failed");
            monitoring.record_session_cleanup_failure(duration);
        }
    }
}

pub fn spawn_monitoring_sampler(tasks: &mut BackgroundTasks, monitoring: Monitoring) {
    let period = monitoring.sample_interval().max(Duration::from_millis(1));
    tasks.spawn(async move {
        let mut ticker = interval(period);
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        ticker.tick().await;
        loop {
            monitoring.record_sample();
            ticker.tick().await;
        }
    });
}
