import { useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  createRole,
  updateRole,
  type PermissionEntry,
  type Role,
} from '../api/admin'
import { isUnauthorized } from '../api/client'
import { applyFieldError } from '../auth/form-errors'
import { useProduct } from '../productContext'
import { adminErrorMessage } from './messages'
import { permissionLabel } from './permissionLabels'

interface RoleFormProps {
  permissions: PermissionEntry[]
  editingRole: Role | null
  onSaved: (role: Role) => void
  onCancelEdit: () => void
  onSessionExpired: () => void
}

interface FormErrors {
  name?: string
  permissions?: string
  form?: string
}

export default function RoleForm({
  permissions,
  editingRole,
  onSaved,
  onCancelEdit,
  onSessionExpired,
}: RoleFormProps) {
  const isEditing = editingRole !== null
  const [name, setName] = useState(editingRole?.name ?? '')
  const [selected, setSelected] = useState<string[]>(
    editingRole?.permissions ?? [],
  )
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const { permissionLabels } = useProduct()

  function togglePermission(code: string) {
    setSelected((current) =>
      current.includes(code)
        ? current.filter((permission) => permission !== code)
        : [...current, code],
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    setSubmitting(true)
    setErrors({})
    try {
      const input = { name, permissions: selected }
      const role = editingRole
        ? await updateRole(editingRole.id, input)
        : await createRole(input)
      onSaved(role)
    } catch (error) {
      if (isUnauthorized(error)) {
        onSessionExpired()
        return
      }
      const mapped = adminErrorMessage(error)
      applyFieldError(
        mapped.field,
        mapped.message,
        {
          name: (message) => setErrors({ name: message }),
          permissions: (message) => setErrors({ permissions: message }),
        },
        (message) => setErrors({ form: message }),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section aria-labelledby="role-form-title">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Quản trị phân quyền
          </p>
          <CardTitle
            id="role-form-title"
            role="heading"
            aria-level={2}
            className="text-xl font-semibold"
          >
            {isEditing ? 'Sửa vai trò' : 'Tạo vai trò'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate>
            <FieldGroup>
              {errors.form && (
                <Alert variant="destructive">
                  <AlertDescription>{errors.form}</AlertDescription>
                </Alert>
              )}
              <Field data-invalid={errors.name ? true : undefined}>
                <FieldLabel htmlFor="admin-role-name">Tên vai trò</FieldLabel>
                <Input
                  id="admin-role-name"
                  name="role-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="off"
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={
                    errors.name
                      ? 'admin-role-name-description admin-role-name-error'
                      : 'admin-role-name-description'
                  }
                />
                <FieldDescription id="admin-role-name-description">
                  Từ 1 đến 64 ký tự sau khi bỏ khoảng trắng đầu và cuối.
                </FieldDescription>
                {errors.name && (
                  <FieldError id="admin-role-name-error">
                    {errors.name}
                  </FieldError>
                )}
              </Field>
              <FieldSet>
                <FieldLegend>Quyền</FieldLegend>
                <div className="flex flex-col gap-3">
                  {permissions.map((permission) => {
                    const id = `role-permission-${permission.code.replace(':', '-')}`
                    return (
                      <Field key={permission.code} orientation="horizontal">
                        <Checkbox
                          id={id}
                          checked={selected.includes(permission.code)}
                          onCheckedChange={() =>
                            togglePermission(permission.code)
                          }
                        />
                        <FieldContent>
                          <FieldLabel
                            htmlFor={id}
                            className="flex-col items-start gap-0.5"
                          >
                            <span>
                              {permissionLabel(
                                permission.code,
                                permission.description,
                                permissionLabels,
                              )}
                            </span>
                            <code className="text-xs font-normal text-muted-foreground">
                              {permission.code}
                            </code>
                          </FieldLabel>
                        </FieldContent>
                      </Field>
                    )
                  })}
                </div>
                {errors.permissions && (
                  <FieldError>{errors.permissions}</FieldError>
                )}
              </FieldSet>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting ? true : undefined}
                >
                  {submitting
                    ? isEditing
                      ? 'Đang lưu…'
                      : 'Đang tạo…'
                    : isEditing
                      ? 'Lưu thay đổi'
                      : 'Tạo vai trò'}
                </Button>
                {isEditing && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onCancelEdit}
                    disabled={submitting}
                  >
                    Hủy
                  </Button>
                )}
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
