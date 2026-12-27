create table users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique check (email = lower(email)),
    password_hash text not null,
    created_at timestamptz not null default now(),
    constraint users_email_length check (char_length(email) between 1 and 254)
);
