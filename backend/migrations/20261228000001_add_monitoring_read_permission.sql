insert into permissions (code, description)
values ('monitoring:read', 'Read monitoring overview');

insert into role_permissions (role_id, permission_code)
select r.id, 'monitoring:read'
from roles r
where r.key = 'admin';
