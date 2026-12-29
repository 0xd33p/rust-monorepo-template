use std::process::ExitCode;

use app_backend::{
    app,
    background::{
        BackgroundTasks, SESSION_CLEANUP_INTERVAL, spawn_monitoring_sampler, spawn_session_cleanup,
    },
    cli,
    config::{Config, DEFAULT_LOG_FILTER},
    db,
    features::monitoring,
    shutdown,
    state::AppState,
};
use tokio::sync::watch;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> ExitCode {
    let _ = dotenvy::dotenv();

    match cli::parse(std::env::args_os().skip(1)) {
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::from(2);
        }
        Ok(Some(command)) => {
            init_tracing(
                &std::env::var("LOG_FILTER").unwrap_or_else(|_| DEFAULT_LOG_FILTER.to_owned()),
            );
            return match cli::run(command).await {
                Ok(()) => ExitCode::SUCCESS,
                Err(error) => {
                    eprintln!("{error}");
                    ExitCode::FAILURE
                }
            };
        }
        Ok(None) => {}
    }

    if let Err(error) = run_server().await {
        tracing::error!(error = %error, "backend failed");
        eprintln!("backend failed: {error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}

async fn run_server() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env()?;
    init_tracing(&config.log_filter);
    if config.smtp.is_none() {
        tracing::warn!(
            "SMTP is not configured; password reset email delivery is disabled and forgot-password returns 503"
        );
    }

    let pool = db::connect(&config.database_url).await?;
    db::run_migrations(&pool).await?;
    let state = AppState::from_config(pool, &config)?;

    let listener = tokio::net::TcpListener::bind(config.bind_addr).await?;
    let metrics_listener = match config.metrics_bind_addr {
        Some(addr) => Some(monitoring::bind_metrics_listener(addr).await?),
        None => None,
    };
    let mut background_tasks = BackgroundTasks::new();
    spawn_session_cleanup(
        &mut background_tasks,
        state.pool.clone(),
        state.monitoring.clone(),
        SESSION_CLEANUP_INTERVAL,
    );
    spawn_monitoring_sampler(&mut background_tasks, state.monitoring.clone());

    let metrics = state.monitoring.clone();
    let app = app::router(state);

    tracing::info!(address = %listener.local_addr()?, "backend listening");
    if let Some(listener) = metrics_listener.as_ref() {
        tracing::info!(address = %listener.local_addr()?, "metrics listener listening");
    }

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let signal_task = tokio::spawn(async move {
        shutdown::signal().await;
        let _ = shutdown_tx.send(true);
    });

    let metrics_server = metrics_listener.map(|metrics_listener| {
        axum::serve(metrics_listener, monitoring::metrics_router(metrics))
            .with_graceful_shutdown(wait_for_shutdown(shutdown_rx.clone()))
    });
    let main_server = axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(wait_for_shutdown(shutdown_rx));
    let serve_result = match metrics_server {
        Some(metrics_server) => tokio::try_join!(main_server, metrics_server).map(|_| ()),
        None => main_server.await,
    };
    signal_task.abort();
    background_tasks.abort_all().await;
    serve_result?;

    tracing::info!("backend stopped gracefully");
    Ok(())
}

async fn wait_for_shutdown(mut receiver: watch::Receiver<bool>) {
    let _ = receiver.wait_for(|shutdown| *shutdown).await;
}

fn init_tracing(filter: &str) {
    let env_filter = EnvFilter::try_new(filter).unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(env_filter)
        .try_init();
}
