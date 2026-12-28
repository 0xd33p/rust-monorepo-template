import { Navigate, Route, Routes } from 'react-router'
import AdminApp from './admin/AdminApp'
import type { AdminState } from './admin/session'
import type { AppState } from './bootstrap'
import { product } from './product'
import SessionApp from './SessionApp'
import './App.css'

interface AppProps {
  adminInitial: AdminState | null
  appInitial: AppState | null
}

export default function App({ adminInitial, appInitial }: AppProps) {
  return (
    <Routes>
      <Route
        path="/admin/*"
        element={
          adminInitial ? (
            <AdminApp initial={adminInitial} />
          ) : (
            <Navigate to="/" replace />
          )
        }
      />
      <Route
        path="/*"
        element={
          appInitial ? (
            <SessionApp initialState={appInitial} product={product} />
          ) : (
            <Navigate to="/admin" replace />
          )
        }
      />
    </Routes>
  )
}
