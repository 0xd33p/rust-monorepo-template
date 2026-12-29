alter table users
    add column password_version integer not null default 1
        constraint users_password_version_positive check (password_version > 0);
