import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadInitialState } from './auth/session.ts'

const initialState = await loadInitialState()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialState={initialState} />
  </StrictMode>,
)
