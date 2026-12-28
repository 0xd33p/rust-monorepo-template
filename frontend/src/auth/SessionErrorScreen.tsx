import { Button } from '@0xd33p/ui'
import './auth.css'

interface SessionErrorScreenProps {
  message: string
  retrying: boolean
  onRetry: () => void
  eyebrow?: string
  title?: string
}

export default function SessionErrorScreen({
  message,
  retrying,
  onRetry,
  eyebrow = 'Sổ ghi chú',
  title = 'Không thể kiểm tra phiên đăng nhập',
}: SessionErrorScreenProps) {
  return (
    <main className="auth-page">
      <section
        className="auth-card session-error"
        aria-labelledby="session-error-title"
      >
        <header className="auth-card-header">
          <p className="eyebrow">{eyebrow}</p>
          <h1 id="session-error-title">{title}</h1>
        </header>
        <p className="lede" role="alert">
          {message}
        </p>
        <Button
          type="button"
          size="lg"
          loading={retrying}
          onClick={onRetry}
          className="session-error-action"
        >
          {retrying ? 'Đang thử lại…' : 'Thử lại'}
        </Button>
      </section>
    </main>
  )
}
