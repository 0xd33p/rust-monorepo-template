import { Button, Checkbox, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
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
    <section className="admin-panel" aria-labelledby="role-form-title">
      <div className="panel-heading">
        <p className="eyebrow">Quản trị phân quyền</p>
        <h2 id="role-form-title">
          {isEditing ? 'Sửa vai trò' : 'Tạo vai trò'}
        </h2>
      </div>

      <form className="role-form" onSubmit={handleSubmit} noValidate>
        {errors.form && (
          <p className="form-error" role="alert">
            {errors.form}
          </p>
        )}

        <Field
          id="admin-role-name"
          label="Tên vai trò"
          description="Từ 1 đến 64 ký tự sau khi bỏ khoảng trắng đầu và cuối."
          error={
            errors.name ? <span role="alert">{errors.name}</span> : undefined
          }
        >
          <Input
            name="role-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </Field>

        <fieldset className="permission-fieldset">
          <legend>Quyền</legend>
          <div className="permission-options">
            {permissions.map((permission) => {
              const id = `role-permission-${permission.code.replace(':', '-')}`
              return (
                <Checkbox
                  key={permission.code}
                  id={id}
                  label={permissionLabel(
                    permission.code,
                    permission.description,
                    permissionLabels,
                  )}
                  description={<code>{permission.code}</code>}
                  checked={selected.includes(permission.code)}
                  onChange={() => togglePermission(permission.code)}
                />
              )
            })}
          </div>
          {errors.permissions && (
            <p className="field-error" role="alert">
              {errors.permissions}
            </p>
          )}
        </fieldset>

        <div className="role-form-actions">
          <Button type="submit" loading={submitting}>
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
      </form>
    </section>
  )
}
