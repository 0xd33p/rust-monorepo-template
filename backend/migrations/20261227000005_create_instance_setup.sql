create table instance_setup (
    singleton boolean primary key default true check (singleton),
    completed_at timestamptz,
    owner_user_id uuid references users(id) on delete restrict,
    constraint instance_setup_pair check (
        (completed_at is null) = (owner_user_id is null)
    )
);

insert into instance_setup (singleton) values (true);

update instance_setup s
set completed_at = now(),
    owner_user_id = a.user_id
from (
    select ur.user_id
    from user_roles ur
    join roles r on r.id = ur.role_id
    where r.key = 'admin'
    order by ur.assigned_at, ur.user_id
    limit 1
) a;
