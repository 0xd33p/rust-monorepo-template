create table notes (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references users(id) on delete cascade,
    title text not null,
    body text not null,
    created_at timestamptz not null default now(),
    constraint notes_title_length check (
        title = btrim(title) and char_length(title) between 1 and 120
    ),
    constraint notes_body_length check (char_length(body) <= 10000)
);

create index notes_owner_created_at_idx on notes (owner_id, created_at desc, id desc);
