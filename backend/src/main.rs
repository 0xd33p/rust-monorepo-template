use notes_backend::{
    app,
    background::{BackgroundTasks, SESSION_CLEANUP_INTERVAL, spawn_session_cleanup},
    config::Config,
    db,
    features::setup,
    shutdown,
    state::AppState,
};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    if let Err(error) = run().await {
        tracing::error!(error = %error, "backend failed");
        eprintln!("backend failed: {error}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let _ = dotenvy::dotenv();
    let config = Config::from_env()?;
    init_tracing(&config.log_filter);

    let pool = db::connect(&config.database_url).await?;
    db::run_migrations(&pool).await?;
    setup::warn_on_startup(&pool, config.setup_token.is_some()).await?;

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
