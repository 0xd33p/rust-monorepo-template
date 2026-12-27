import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadInitialSession } from './auth/session.ts'

const initialSession = await loadInitialSession()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialSession={initialSession} />
  </StrictMode>,
)
