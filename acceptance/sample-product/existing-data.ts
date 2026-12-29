const existingEmail = 'upgrade-existing@example.com'
const existingPasswordHash = 'hash'
const existingRole = 'Existing custom'
const existingProject = 'Existing project'

export interface ExistingProductData {
  userId: string
  userCreatedAt: string
  roleId: string
  roleCreatedAt: string
  projectId: string
}

export async function seedExistingProductData(
  databaseUrl: string,
): Promise<ExistingProductData> {
  const sql = new Bun.SQL(databaseUrl)
  try {
    const [user] = await sql`
      insert into users (email, password_hash)
      values (${existingEmail}, ${existingPasswordHash})
      returning id::text as id, created_at::text as created_at
    `
    await sql`insert into user_roles (user_id, role_id) select ${user.id}, id from roles where key = 'member'`
    const [role] = await sql`
      insert into roles (name)
      values (${existingRole})
      returning id::text as id, created_at::text as created_at
    `
    await sql`insert into role_permissions (role_id, permission_code) values (${role.id}, 'projects:read'), (${role.id}, 'monitoring:read')`
    await sql`insert into user_roles (user_id, role_id) values (${user.id}, ${role.id})`
    const [project] = await sql`
      insert into projects (name)
      values (${existingProject})
      returning id::text as id
    `
    return {
      userId: user.id,
      userCreatedAt: user.created_at,
      roleId: role.id,
      roleCreatedAt: role.created_at,
      projectId: project.id,
    }
  } finally {
    await sql.close()
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function sorted(values: string[]): string[] {
  return [...values].sort()
}

export async function verifyExistingProductData(
  databaseUrl: string,
  expected: ExistingProductData,
): Promise<void> {
  const sql = new Bun.SQL(databaseUrl)
  try {
    const users = await sql`
      select id::text as id, email, password_hash, created_at::text as created_at
      from users
    `
    assert(
      users.length === 1 &&
        users[0].id === expected.userId &&
        users[0].email === existingEmail &&
        users[0].password_hash === existingPasswordHash &&
        users[0].created_at === expected.userCreatedAt,
      'existing User row changed',
    )

    const roles = await sql`
      select id::text as id, name, created_at::text as created_at
      from roles
      where id = ${expected.roleId}
    `
    assert(
      roles.length === 1 &&
        roles[0].name === existingRole &&
        roles[0].created_at === expected.roleCreatedAt,
      'existing custom Role row changed',
    )

    const assignedRoles = await sql`
      select coalesce(r.key, r.name) as name
      from user_roles ur
      join roles r on r.id = ur.role_id
      where ur.user_id = ${expected.userId}
    `
    const roleNames = sorted(
      assignedRoles.map((row: { name: string }) => row.name),
    )
    assert(
      roleNames.length === 2 &&
        roleNames[0] === 'Existing custom' &&
        roleNames[1] === 'member',
      `existing User role assignments changed: ${roleNames.join(', ')}`,
    )

    const grants = await sql`
      select permission_code
      from role_permissions
      where role_id = ${expected.roleId}
    `
    const grantCodes = sorted(
      grants.map((row: { permission_code: string }) => row.permission_code),
    )
    assert(
      grantCodes.length === 2 &&
        grantCodes[0] === 'monitoring:read' &&
        grantCodes[1] === 'projects:read',
      `existing custom Role grants changed: ${grantCodes.join(', ')}`,
    )

    const projects = await sql`
      select id::text as id, name from projects
    `
    assert(
      projects.length === 1 &&
        projects[0].id === expected.projectId &&
        projects[0].name === existingProject,
      'existing product data changed',
    )

    const notesPermissions = await sql`
      select count(*)::int as count from permissions where code like 'notes:%'
    `
    assert(
      notesPermissions[0].count === 0,
      'retired notes permissions are still present',
    )
    const notesTable = await sql`
      select to_regclass('public.notes')::text as name
    `
    assert(notesTable[0].name === null, 'notes table was not removed')

    for (const key of ['admin', 'member']) {
      const rows = await sql`
        select rp.permission_code
        from role_permissions rp
        join roles r on r.id = rp.role_id
        where r.key = ${key}
      `
      const codes = sorted(
        rows.map((row: { permission_code: string }) => row.permission_code),
      )
      const expectedCodes =
        key === 'admin'
          ? ['monitoring:read', 'projects:read', 'roles:manage']
          : ['projects:read']
      assert(
        codes.length === expectedCodes.length &&
          codes.every((code, index) => code === expectedCodes[index]),
        `${key} permissions changed: ${codes.join(', ')}`,
      )
    }
  } finally {
    await sql.close()
  }
}
