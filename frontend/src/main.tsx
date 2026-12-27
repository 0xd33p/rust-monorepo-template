import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { fetchCurrentUser } from './api/auth.ts'

const initialUser = await fetchCurrentUser().catch(() => null)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialUser={initialUser} />
  </StrictMode>,
)
