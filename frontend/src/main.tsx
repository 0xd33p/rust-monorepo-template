import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { fetchSystemStatus } from './api/status.ts'

const initialStatus = await fetchSystemStatus()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialStatus={initialStatus} />
  </StrictMode>,
)
