use crate::product::ProductPermission;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum TemplatePermission {
    MonitoringRead,
    RolesManage,
}

impl TemplatePermission {
    pub const ALL: [Self; 2] = [Self::MonitoringRead, Self::RolesManage];

    pub const fn code(self) -> &'static str {
        match self {
            Self::MonitoringRead => "monitoring:read",
            Self::RolesManage => "roles:manage",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|permission| permission.code() == code)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Permission {
    Template(TemplatePermission),
    Product(ProductPermission),
}

impl Permission {
    pub const ALL: [Self; PERMISSION_COUNT] = combine_permissions();

    pub const fn code(self) -> &'static str {
        match self {
            Self::Template(permission) => permission.code(),
            Self::Product(permission) => permission.code(),
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|permission| permission.code() == code)
    }
}

const TEMPLATE_PERMISSION_COUNT: usize = TemplatePermission::ALL.len();
const PRODUCT_PERMISSION_COUNT: usize = ProductPermission::ALL.len();
const PERMISSION_COUNT: usize = TEMPLATE_PERMISSION_COUNT + PRODUCT_PERMISSION_COUNT;

const fn combine_permissions() -> [Permission; PERMISSION_COUNT] {
    let template = TemplatePermission::ALL;
    let product = ProductPermission::ALL;
    let mut combined = [Permission::Template(TemplatePermission::MonitoringRead); PERMISSION_COUNT];

    let mut template_index = 0;
    while template_index < TEMPLATE_PERMISSION_COUNT {
        combined[template_index] = Permission::Template(template[template_index]);
        template_index += 1;
    }

    let mut product_index = 0;
    while product_index < PRODUCT_PERMISSION_COUNT {
        combined[TEMPLATE_PERMISSION_COUNT + product_index] =
            Permission::Product(product[product_index]);
        product_index += 1;
    }

    combined
}
