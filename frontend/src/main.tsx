import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import '@0xd33p/ui/styles.css'
import App from './App.tsx'
import { loadAdminInitialState } from './admin/session.ts'
import { loadInitialState } from './bootstrap.ts'
import { applyDocumentBranding } from './documentBranding.ts'
import { product } from './product/index.ts'
import { isAdminPath } from './routing.ts'

applyDocumentBranding(product)

const adminPath = isAdminPath(window.location.pathname)
const adminInitial = adminPath ? await loadAdminInitialState() : null
const appInitial = adminPath ? null : await loadInitialState()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App adminInitial={adminInitial} appInitial={appInitial} />
    </BrowserRouter>
  </StrictMode>,
)
