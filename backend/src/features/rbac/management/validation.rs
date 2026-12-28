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

pub fn validate_user_search(email: String) -> Result<String, &'static str> {
    let email = email.trim().to_lowercase();
    if !(1..=254).contains(&email.chars().count()) {
        return Err("email");
    }
    Ok(email)
}

pub fn validate_role_ids(raw: Vec<String>) -> Result<Vec<uuid::Uuid>, &'static str> {
    let mut role_ids = Vec::new();
    for value in raw {
        let role_id = uuid::Uuid::parse_str(value.trim()).map_err(|_| "role_ids")?;
        if !role_ids.contains(&role_id) {
            role_ids.push(role_id);
        }
    }
    Ok(role_ids)
}
