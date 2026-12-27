import { useState } from 'react'
import type { User } from './api/auth'
import AuthScreen from './auth/AuthScreen'
import SignedInShell from './auth/SignedInShell'
import './App.css'

interface AppProps {
  initialUser: User | null
}

export default function App({ initialUser }: AppProps) {
  const [user, setUser] = useState<User | null>(initialUser)

  if (user === null) {
    return <AuthScreen onAuthenticated={setUser} />
  }

  return <SignedInShell user={user} onSignedOut={() => setUser(null)} />
}
