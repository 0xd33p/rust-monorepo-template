import { acceptanceDatabaseName } from './config'
import { runChecked } from './process'

export async function runSql(statement: string): Promise<void> {
  await runChecked('docker', [
    'compose',
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    'starter',
    '-d',
    acceptanceDatabaseName,
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    statement,
  ])
}

export async function removeOwnerRoles(): Promise<void> {
  await runSql(
    `delete from user_roles
     where user_id = (
       select owner_user_id
       from instance_setup
       where singleton = true
     )`,
  )
}

export async function restoreOwnerAdminRole(): Promise<void> {
  await runSql(
    `insert into user_roles (user_id, role_id)
     select s.owner_user_id, r.id
     from instance_setup s
     cross join roles r
     where s.singleton = true
       and r.key = 'admin'
       and s.owner_user_id is not null
     on conflict (user_id, role_id) do nothing`,
  )
}
