import { useState, type FormEvent } from 'react'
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
    <section className="admin-panel" aria-labelledby="user-assignment-title">
      <div className="panel-heading">
        <p className="eyebrow">Người dùng</p>
        <h2 id="user-assignment-title">Phân quyền người dùng</h2>
      </div>
      <form className="user-search" onSubmit={handleSearch} noValidate>
        <div className="field">
          <label htmlFor="admin-user-email">Tìm theo email</label>
          <input
            id="admin-user-email"
            name="user-email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="nguoi@example.com"
            aria-invalid={error ? true : undefined}
            autoComplete="off"
          />
        </div>
        <button className="primary-button" type="submit" disabled={searching}>
          {searching ? 'Đang tìm…' : 'Tìm người dùng'}
        </button>
      </form>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {users !== null && users.length === 0 && (
        <p className="role-empty">Không tìm thấy người dùng nào.</p>
      )}
      {users !== null && users.length > 0 && (
        <ul className="user-list">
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
    </section>
  )
}
