import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { searchUsers, type AdminUser, type Role } from '../api/admin'
import { isUnauthorized } from '../api/client'
import UserItem from './UserItem'
import { adminErrorMessage } from './messages'

interface UserAssignmentProps {
  roles: Role[]
  onSessionExpired: () => void
}

export default function UserAssignment({
  roles,
  onSessionExpired,
}: UserAssignmentProps) {
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [searchVersion, setSearchVersion] = useState(0)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching) {
      return
    }
    setSearching(true)
    setError(null)
    try {
      const results = await searchUsers(query)
      setSearchVersion((current) => current + 1)
      setUsers(results)
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(adminErrorMessage(failure).message)
    } finally {
      setSearching(false)
    }
  }

  function handleUpdated(updated: AdminUser) {
    setUsers((current) =>
      current
        ? current.map((user) => (user.id === updated.id ? updated : user))
        : current,
    )
  }

  return (
    <section aria-labelledby="user-assignment-title">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Người dùng
          </p>
          <CardTitle
            id="user-assignment-title"
            role="heading"
            aria-level={2}
            className="text-xl font-semibold"
          >
            Phân quyền người dùng
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={handleSearch}
            noValidate
          >
            <Field
              className="min-w-0 flex-1 basis-60"
              data-invalid={error ? true : undefined}
            >
              <FieldLabel htmlFor="admin-user-email">Tìm theo email</FieldLabel>
              <Input
                id="admin-user-email"
                name="user-email"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="nguoi@example.com"
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={
                  error ? 'admin-user-email-error' : undefined
                }
              />
              {error && (
                <FieldError id="admin-user-email-error">{error}</FieldError>
              )}
            </Field>
            <Button
              type="submit"
              disabled={searching}
              aria-busy={searching ? true : undefined}
            >
              {searching ? 'Đang tìm…' : 'Tìm người dùng'}
            </Button>
          </form>
          {users !== null && users.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Không tìm thấy người dùng nào.
            </p>
          )}
          {users !== null && users.length > 0 && (
            <ul className="flex flex-col gap-4">
              {users.map((user) => (
                <UserItem
                  key={`${searchVersion}-${user.id}`}
                  user={user}
                  roles={roles}
                  onUpdated={handleUpdated}
                  onSessionExpired={onSessionExpired}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
