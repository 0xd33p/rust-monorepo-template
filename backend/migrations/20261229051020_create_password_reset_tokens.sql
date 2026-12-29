create table password_reset_tokens (
    user_id uuid primary key references users(id) on delete cascade,
    token_hash text not null unique check (char_length(token_hash) = 64),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    constraint password_reset_tokens_expiry_after_creation check (expires_at > created_at)
);

create index password_reset_tokens_expires_at_idx on password_reset_tokens (expires_at);
