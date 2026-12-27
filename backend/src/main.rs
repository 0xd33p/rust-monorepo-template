use std::process::ExitCode;

use notes_backend::{
    app,
    background::{BackgroundTasks, SESSION_CLEANUP_INTERVAL, spawn_session_cleanup},
    cli,
    config::{Config, DEFAULT_LOG_FILTER},
    db,
    features::setup,
    shutdown,
    state::AppState,
};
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

    let pool = db::connect(&config.database_url).await?;
    db::run_migrations(&pool).await?;
    setup::warn_on_startup(&pool, config.setup_token.as_ref()).await?;

    let listener = tokio::net::TcpListener::bind(config.bind_addr).await?;
    let mut background_tasks = BackgroundTasks::new();
    spawn_session_cleanup(
        &mut background_tasks,
        pool.clone(),
        SESSION_CLEANUP_INTERVAL,
    );

    let app = app::router(AppState::from_config(pool, &config));

    tracing::info!(address = %listener.local_addr()?, "backend listening");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown::signal())
    .await?;

    background_tasks.abort_all().await;
    tracing::info!("backend stopped gracefully");
    Ok(())
}

fn init_tracing(filter: &str) {
    let env_filter = EnvFilter::try_new(filter).unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(env_filter)
        .try_init();
}
