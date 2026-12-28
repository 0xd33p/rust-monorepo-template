use std::{
    io::{Read, Write},
    net::{SocketAddr, TcpListener, TcpStream},
    process::{Child, Command, ExitStatus, Stdio},
    time::{Duration, Instant},
};

use sqlx::PgPool;

const READY_TIMEOUT: Duration = Duration::from_secs(15);
const EXIT_TIMEOUT: Duration = Duration::from_secs(10);

struct HttpResponse {
    status: u16,
    content_type: Option<String>,
    body: String,
}

struct BackendProcess {
    child: Child,
}

impl BackendProcess {
    fn spawn(db_url: &str, main_addr: SocketAddr, metrics_addr: Option<SocketAddr>) -> Self {
        let mut command = Command::new(env!("CARGO_BIN_EXE_notes-backend"));
        command
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .env("BIND_ADDR", main_addr.to_string())
            .env("DATABASE_URL", db_url)
            .env("APP_ORIGIN", "http://localhost:5173")
            .env("COOKIE_SECURE", "false")
            .env("LOG_FILTER", "info")
            .env("SQLX_OFFLINE", "true")
            .env_remove("SETUP_TOKEN")
            .env_remove("METRICS_BIND_ADDR")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(addr) = metrics_addr {
            command.env("METRICS_BIND_ADDR", addr.to_string());
        }
        let child = command.spawn().expect("backend process should start");
        Self { child }
    }

    fn take_logs(&mut self) -> String {
        let mut logs = String::new();
        if let Some(mut stdout) = self.child.stdout.take() {
            let _ = stdout.read_to_string(&mut logs);
        }
        if let Some(mut stderr) = self.child.stderr.take() {
            let _ = stderr.read_to_string(&mut logs);
        }
        logs
    }

    fn kill_and_take_logs(&mut self) -> String {
        let _ = self.child.kill();
        let _ = self.child.wait();
        self.take_logs()
    }
}

impl Drop for BackendProcess {
    fn drop(&mut self) {
        if self.child.try_wait().ok().flatten().is_none() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

async fn test_database_url(pool: &PgPool) -> String {
    let base = dotenvy::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let mut url = url::Url::parse(&base).expect("valid DATABASE_URL");
    let database: String = sqlx::query_scalar("select current_database()")
        .fetch_one(pool)
        .await
        .expect("current database");
    url.set_path(&format!("/{database}"));
    url.to_string()
}

fn free_local_addr() -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind ephemeral port");
    listener.local_addr().expect("local address")
}

fn send_sigterm(pid: u32) {
    let status = Command::new("kill")
        .arg("-TERM")
        .arg(pid.to_string())
        .status()
        .expect("kill should run");
    assert!(status.success(), "SIGTERM should be delivered");
}

async fn wait_for_exit(process: &mut BackendProcess, timeout: Duration) -> Option<ExitStatus> {
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(status) = process.child.try_wait().expect("try_wait should succeed") {
            return Some(status);
        }
        if Instant::now() >= deadline {
            return None;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

fn http_get(addr: SocketAddr, path: &str) -> Option<HttpResponse> {
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(500)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    stream
        .set_write_timeout(Some(Duration::from_secs(2)))
        .ok()?;
    let request = format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).ok()?;
    let mut raw = String::new();
    stream.read_to_string(&mut raw).ok()?;
    let (head, body) = raw.split_once("\r\n\r\n")?;
    let mut lines = head.lines();
    let status = lines.next()?.split_whitespace().nth(1)?.parse().ok()?;
    let content_type = lines.find_map(|line| {
        let (name, value) = line.split_once(':')?;
        if name.eq_ignore_ascii_case("content-type") {
            Some(value.trim().to_owned())
        } else {
            None
        }
    });
    Some(HttpResponse {
        status,
        content_type,
        body: body.to_owned(),
    })
}

async fn http_get_async(addr: SocketAddr, path: &str) -> Option<HttpResponse> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || http_get(addr, &path))
        .await
        .ok()
        .flatten()
}

async fn wait_until_ready(
    process: &mut BackendProcess,
    main_addr: SocketAddr,
    metrics_addr: Option<SocketAddr>,
) -> Result<(), String> {
    let deadline = Instant::now() + READY_TIMEOUT;
    loop {
        if let Some(status) = process.child.try_wait().expect("try_wait should succeed") {
            return Err(format!(
                "backend exited early with {status}:\n{}",
                process.take_logs()
            ));
        }
        let main_ready = http_get_async(main_addr, "/api/health")
            .await
            .is_some_and(|response| response.status == 200);
        let metrics_ready = match metrics_addr {
            Some(addr) => http_get_async(addr, "/metrics")
                .await
                .is_some_and(|response| response.status == 200),
            None => true,
        };
        if main_ready && metrics_ready {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Err(format!(
                "backend did not become ready:\n{}",
                process.kill_and_take_logs()
            ));
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

#[sqlx::test]
async fn metrics_listener_serves_prometheus_and_shuts_down_with_main_server(pool: PgPool) {
    let db_url = test_database_url(&pool).await;
    let main_addr = free_local_addr();
    let metrics_addr = free_local_addr();
    let mut backend = BackendProcess::spawn(&db_url, main_addr, Some(metrics_addr));
    wait_until_ready(&mut backend, main_addr, Some(metrics_addr))
        .await
        .expect("backend should start");

    let metrics = http_get_async(metrics_addr, "/metrics")
        .await
        .expect("metrics response");
    assert_eq!(metrics.status, 200);
    let content_type = metrics.content_type.expect("content type");
    assert!(
        content_type.starts_with("text/plain"),
        "content-type was {content_type}"
    );
    assert!(
        content_type.contains("version=0.0.4"),
        "content-type was {content_type}"
    );
    assert!(
        metrics.body.contains("app_build_info{version=\"0.1.0\"} 1"),
        "body was:\n{}",
        metrics.body
    );
    assert!(
        metrics.body.contains("app_uptime_seconds "),
        "body was:\n{}",
        metrics.body
    );

    let unauthorized = http_get_async(main_addr, "/api/auth/me")
        .await
        .expect("main API response");
    assert_eq!(unauthorized.status, 401);

    let after = http_get_async(metrics_addr, "/metrics")
        .await
        .expect("metrics response");
    assert!(
        after.body.contains(
            "http_requests_total{method=\"GET\",route=\"/api/auth/me\",status=\"401\"} 1"
        ),
        "body was:\n{}",
        after.body
    );
    assert!(
        !after.body.contains("/api/health"),
        "body was:\n{}",
        after.body
    );
    assert!(
        !after.body.contains("route=\"/metrics\""),
        "body was:\n{}",
        after.body
    );

    send_sigterm(backend.child.id());
    let status = wait_for_exit(&mut backend, EXIT_TIMEOUT)
        .await
        .expect("backend should stop after SIGTERM");
    assert!(
        status.success(),
        "status was {status}:\n{}",
        backend.take_logs()
    );
    assert!(http_get_async(main_addr, "/api/health").await.is_none());
    assert!(http_get_async(metrics_addr, "/metrics").await.is_none());
}

#[sqlx::test]
async fn unset_metrics_listener_leaves_the_api_unchanged(pool: PgPool) {
    let db_url = test_database_url(&pool).await;
    let main_addr = free_local_addr();
    let mut backend = BackendProcess::spawn(&db_url, main_addr, None);
    wait_until_ready(&mut backend, main_addr, None)
        .await
        .expect("backend should start");

    assert_eq!(
        http_get_async(main_addr, "/api/health")
            .await
            .expect("health response")
            .status,
        200
    );
    assert_eq!(
        http_get_async(main_addr, "/api/ready")
            .await
            .expect("ready response")
            .status,
        200
    );
    assert_eq!(
        http_get_async(main_addr, "/metrics")
            .await
            .expect("metrics path on main listener")
            .status,
        404
    );

    send_sigterm(backend.child.id());
    let status = wait_for_exit(&mut backend, EXIT_TIMEOUT)
        .await
        .expect("backend should stop after SIGTERM");
    assert!(status.success(), "status was {status}");
    let logs = backend.take_logs();
    assert!(
        !logs.contains("metrics listener"),
        "unexpected metrics listener activity:\n{logs}"
    );
}

#[sqlx::test]
async fn occupied_metrics_addr_fails_startup_with_clear_error(pool: PgPool) {
    let db_url = test_database_url(&pool).await;
    let main_addr = free_local_addr();
    let occupied = TcpListener::bind("127.0.0.1:0").expect("occupy port");
    let metrics_addr = occupied.local_addr().expect("occupied address");
    let mut backend = BackendProcess::spawn(&db_url, main_addr, Some(metrics_addr));

    let status = wait_for_exit(&mut backend, READY_TIMEOUT)
        .await
        .expect("backend should fail fast when the metrics port is occupied");
    assert!(!status.success(), "backend should exit non-zero");
    let logs = backend.take_logs();
    assert!(logs.contains("METRICS_BIND_ADDR"), "logs were:\n{logs}");
    assert!(
        logs.contains(&metrics_addr.to_string()),
        "logs were:\n{logs}"
    );
    assert!(logs.contains("failed to bind"), "logs were:\n{logs}");
}
