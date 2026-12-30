import { useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { replaceUserRoles, type AdminUser, type Role } from '../api/admin'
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
    <li>
      <Card size="sm">
        <CardHeader>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-base font-medium break-words">
              {user.email}
            </h3>
            {user.is_owner && (
              <Badge variant="secondary">Chủ sở hữu được bảo vệ</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {user.is_owner && (
            <p className="text-sm text-muted-foreground">
              Tài khoản này phải giữ quyền quản trị vai trò.
            </p>
          )}
          <form onSubmit={handleSubmit} noValidate>
            <div className="flex flex-col gap-3">
              <FieldSet>
                <FieldLegend>Vai trò được gán</FieldLegend>
                <div className="flex flex-col gap-3">
                  {roles.map((role) => {
                    const id = `user-${user.id}-role-${role.id}`
                    return (
                      <Field key={role.id} orientation="horizontal">
                        <Checkbox
                          id={id}
                          checked={selected.includes(role.id)}
                          onCheckedChange={() => toggleRole(role.id)}
                        />
                        <FieldContent>
                          <FieldLabel
                            htmlFor={id}
                            className="flex-col items-start gap-0.5"
                          >
                            <span>{role.name}</span>
                            <code className="text-xs font-normal text-muted-foreground">
                              {role.key ?? 'custom'}
                            </code>
                          </FieldLabel>
                        </FieldContent>
                      </Field>
                    )
                  })}
                </div>
              </FieldSet>
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              {saved && (
                <p role="status" className="text-sm text-muted-foreground">
                  Đã lưu quyền cho người dùng này.
                </p>
              )}
              <div>
                <Button
                  type="submit"
                  disabled={saving}
                  aria-busy={saving ? true : undefined}
                >
                  {saving ? 'Đang lưu…' : 'Lưu vai trò'}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>
    </li>
  )
}
