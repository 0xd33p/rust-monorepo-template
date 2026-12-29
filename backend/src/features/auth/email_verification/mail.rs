use std::time::Duration;

use chrono::{DateTime, Utc};

use crate::mail::MailMessage;

pub(super) fn build_email(
    to: &str,
    verification_link: &str,
    expires_at: DateTime<Utc>,
    token_ttl: Duration,
) -> MailMessage {
    let validity = format_duration_vi(token_ttl);
    let expires_at = expires_at.format("%Y-%m-%d %H:%M:%S UTC");
    let body = format!(
        "Xin chào,\n\nVui lòng xác minh địa chỉ email cho tài khoản của bạn.\n\nMở liên kết sau để xác minh email:\n{verification_link}\n\nLiên kết này có hiệu lực trong {validity} và hết hạn lúc {expires_at}.\nNếu bạn không tạo tài khoản này, hãy bỏ qua email này.\n\nTrân trọng.\n"
    );
    MailMessage {
        to: to.to_owned(),
        subject: "Xác minh địa chỉ email của bạn".to_owned(),
        body,
    }
}

fn format_duration_vi(duration: Duration) -> String {
    let seconds = duration.as_secs();
    if seconds >= 3600 && seconds.is_multiple_of(3600) {
        format!("{} giờ", seconds / 3600)
    } else if seconds >= 60 && seconds.is_multiple_of(60) {
        format!("{} phút", seconds / 60)
    } else {
        format!("{seconds} giây")
    }
}
