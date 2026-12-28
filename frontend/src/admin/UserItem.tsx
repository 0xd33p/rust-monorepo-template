import { useState, type FormEvent } from 'react'
import {
  replaceUserRoles,
  type AdminUser,
  type Role,
} from '../api/admin'
import { isUnauthorized } from '../api/client'
import { adminErrorMessage } from './messages'

interface UserItemProps {
  user: AdminUser
  roles: Role[]
  onUpdated: (user: AdminUser) => void
  onSessionExpired: () => void
}

export default function UserItem({
  user,
  roles,
  onUpdated,
  onSessionExpired,
}: UserItemProps) {
  const [selected, setSelected] = useState<string[]>(user.role_ids)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggleRole(roleId: string) {
    setSaved(false)
    setSelected((current) =>
      current.includes(roleId)
        ? current.filter((id) => id !== roleId)
        : [...current, roleId],
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) {
      return
    }
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const updated = await replaceUserRoles(user.id, selected)
      setSelected(updated.role_ids)
      setSaved(true)
      onUpdated(updated)
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(adminErrorMessage(failure).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className="user-item">
      <div className="user-item-header">
        <h3>{user.email}</h3>
        {user.is_owner && (
          <span className="role-badge owner-badge">
            Chủ sở hữu được bảo vệ
          </span>
        )}
      </div>
      {user.is_owner && (
        <p className="field-hint">
          Tài khoản này phải giữ quyền quản trị vai trò.
        </p>
      )}
      <form className="user-role-form" onSubmit={handleSubmit} noValidate>
        <fieldset className="permission-fieldset">
          <legend>Vai trò được gán</legend>
          <div className="permission-options">
            {roles.map((role) => {
              const id = `user-${user.id}-role-${role.id}`
              return (
                <label key={role.id} htmlFor={id} className="permission-option">
                  <input
                    id={id}
                    type="checkbox"
                    checked={selected.includes(role.id)}
                    onChange={() => toggleRole(role.id)}
                  />
                  <span>
                    {role.name}
                    <code>{role.key ?? 'custom'}</code>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="field-hint" role="status">
            Đã lưu quyền cho người dùng này.
          </p>
        )}
        <div className="role-form-actions">
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu vai trò'}
          </button>
        </div>
      </form>
    </li>
  )
}
