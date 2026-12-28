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
        role="alert"
        aria-labelledby="session-error-title"
      >
        <header className="auth-card-header">
          <p className="eyebrow">{eyebrow}</p>
          <h1 id="session-error-title">{title}</h1>
        </header>
        <p className="lede">{message}</p>
        <button
          className="primary-button"
          type="button"
          onClick={onRetry}
          disabled={retrying}
        >
          {retrying ? 'Đang thử lại…' : 'Thử lại'}
        </button>
      </section>
    </main>
  )
}
