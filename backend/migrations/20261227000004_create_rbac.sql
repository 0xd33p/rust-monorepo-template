create table roles (
    id uuid primary key default gen_random_uuid(),
    key text unique,
    name text not null check (char_length(btrim(name)) between 1 and 64),
    created_at timestamptz not null default now()
);

create unique index roles_name_lower_unique on roles (lower(btrim(name)));

create table permissions (
    code text primary key check (code = lower(btrim(code))),
    description text not null
);

create table role_permissions (
    role_id uuid not null references roles(id) on delete cascade,
    permission_code text not null references permissions(code) on delete restrict,
    granted_at timestamptz not null default now(),
    primary key (role_id, permission_code)
);

create table user_roles (
    user_id uuid not null references users(id) on delete cascade,
    role_id uuid not null references roles(id) on delete restrict,
    assigned_at timestamptz not null default now(),
    primary key (user_id, role_id)
);

create index user_roles_role_id_idx on user_roles (role_id);

insert into permissions (code, description) values
    ('notes:create', 'Create notes'),
    ('notes:read', 'Read notes'),
    ('notes:update', 'Update notes'),
    ('notes:delete', 'Delete notes'),
    ('roles:manage', 'Manage roles and permissions');

insert into roles (key, name) values
    ('admin', 'Admin'),
    ('member', 'Member');

insert into role_permissions (role_id, permission_code)
select r.id, p.code
from roles r
cross join permissions p
where r.key = 'admin';

insert into role_permissions (role_id, permission_code)
select r.id, p.code
from roles r
cross join permissions p
where r.key = 'member'
  and p.code in ('notes:create', 'notes:read', 'notes:update', 'notes:delete');

insert into user_roles (user_id, role_id)
select u.id, r.id
from users u
cross join roles r
where r.key = 'member';

create function roles_protect_builtin() returns trigger
language plpgsql
as $$
begin
    if old.key in ('admin', 'member') then
        raise exception 'built-in role % cannot be modified or deleted', old.key
            using errcode = 'restrict_violation';
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;

    return new;
end;
$$;

create trigger roles_protect_builtin
before update or delete on roles
for each row execute function roles_protect_builtin();

create function role_permissions_protect_builtin() returns trigger
language plpgsql
as $$
declare
    old_role_key text;
    new_role_key text;
begin
    if tg_op = 'INSERT' then
        select key into new_role_key from roles where id = new.role_id;
        if new_role_key = 'member' then
            raise exception 'built-in role permissions cannot be changed'
                using errcode = 'restrict_violation';
        end if;
        return new;
    end if;

    select key into old_role_key from roles where id = old.role_id;
    if old_role_key in ('admin', 'member') then
        raise exception 'built-in role permissions cannot be changed'
            using errcode = 'restrict_violation';
    end if;

    if tg_op = 'UPDATE' then
        select key into new_role_key from roles where id = new.role_id;
        if new_role_key in ('admin', 'member') then
            raise exception 'built-in role permissions cannot be changed'
                using errcode = 'restrict_violation';
        end if;
        return new;
    end if;

    return old;
end;
$$;

create trigger role_permissions_protect_builtin
before insert or update or delete on role_permissions
for each row execute function role_permissions_protect_builtin();
