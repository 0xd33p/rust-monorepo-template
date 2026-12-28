pub struct ValidatedNoteInput {
    pub title: String,
    pub body: String,
}

pub fn validate(raw_title: String, body: String) -> Result<ValidatedNoteInput, &'static str> {
    let title = raw_title.trim().to_owned();
    if !(1..=120).contains(&title.chars().count()) {
        return Err("title");
    }
    if body.chars().count() > 10_000 {
        return Err("body");
    }
    Ok(ValidatedNoteInput { title, body })
}
