use super::super::Permission;

pub struct ValidatedRole {
    pub name: String,
    pub permissions: Vec<Permission>,
}

pub fn validate_role(
    name: String,
    permissions: Vec<String>,
) -> Result<ValidatedRole, &'static str> {
    let name = name.trim().to_owned();
    if !(1..=64).contains(&name.chars().count()) {
        return Err("name");
    }

    let mut parsed = Vec::new();
    for raw in permissions {
        let permission = Permission::from_code(&raw).ok_or("permissions")?;
        if !parsed.contains(&permission) {
            parsed.push(permission);
        }
    }
    parsed.sort_by_key(|permission| permission.code());

    Ok(ValidatedRole {
        name,
        permissions: parsed,
    })
}
