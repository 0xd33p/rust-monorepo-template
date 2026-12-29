alter table users
    add column email_verified_at timestamptz;

update users
set email_verified_at = created_at;

create table email_verification_tokens (
    user_id uuid primary key references users(id) on delete cascade,
    token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    constraint email_verification_tokens_expiry_after_creation check (expires_at > created_at)
);

create index email_verification_tokens_expires_at_idx on email_verification_tokens (expires_at);
