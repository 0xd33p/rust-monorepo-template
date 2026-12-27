use std::{
    future,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use notes_backend::background::BackgroundTasks;

#[tokio::test]
async fn abort_all_cancels_spawned_tasks() {
    let completed = Arc::new(AtomicBool::new(false));
    let completed_flag = Arc::clone(&completed);

    let mut tasks = BackgroundTasks::new();
    tasks.spawn(async move {
        future::pending::<()>().await;
        completed_flag.store(true, Ordering::SeqCst);
    });

    tokio::time::timeout(Duration::from_secs(1), tasks.abort_all())
        .await
        .expect("background tasks should abort promptly");

    assert!(!completed.load(Ordering::SeqCst));
}
