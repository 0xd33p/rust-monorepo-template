create or replace function role_permissions_protect_builtin() returns trigger
language plpgsql
as $$
declare
    old_role_key text;
    new_role_key text;
begin
    if tg_op = 'INSERT' then
        select key into new_role_key from roles where id = new.role_id;
        if new_role_key = 'member'
            and new.permission_code in ('roles:manage', 'monitoring:read') then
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
