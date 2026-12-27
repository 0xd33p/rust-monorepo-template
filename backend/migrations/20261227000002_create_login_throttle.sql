create table login_throttle (
    user_id uuid primary key references users(id) on delete cascade,
    failed_attempts integer not null default 0 check (failed_attempts >= 0),
    locked_until timestamptz
);
