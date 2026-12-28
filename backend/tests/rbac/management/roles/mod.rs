mod conflicts;
mod crud;

fn role_by_name<'a>(body: &'a serde_json::Value, name: &str) -> &'a serde_json::Value {
    body.as_array()
        .expect("roles array")
        .iter()
        .find(|role| role["name"] == name)
        .expect("role by name")
}
