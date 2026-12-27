import './auth.css'

interface SessionErrorScreenProps {
  message: string
  retrying: boolean
  onRetry: () => void
}

export default function SessionErrorScreen({
  message,
  retrying,
  onRetry,
}: SessionErrorScreenProps) {
  return (
    <main className="auth-page">
      <section
        className="auth-card session-error"
        role="alert"
        aria-labelledby="session-error-title"
      >
        <header className="auth-card-header">
          <p className="eyebrow">Sổ ghi chú</p>
          <h1 id="session-error-title">Không thể kiểm tra phiên đăng nhập</h1>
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
