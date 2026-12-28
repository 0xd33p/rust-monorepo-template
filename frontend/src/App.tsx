import { Navigate, Route, Routes } from 'react-router'
import AdminApp from './admin/AdminApp'
import type { AdminState } from './admin/session'
import type { AppState } from './bootstrap'
import NotesApp from './notes/NotesApp'
import './App.css'

interface AppProps {
  adminInitial: AdminState | null
  notesInitial: AppState | null
}

export default function App({ adminInitial, notesInitial }: AppProps) {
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
        path="/"
        element={
          notesInitial ? (
            <NotesApp initialState={notesInitial} />
          ) : (
            <Navigate to="/admin" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
