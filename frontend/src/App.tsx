import { useState } from 'react'
import {
  fetchSystemStatus,
  type CheckResult,
  type SystemStatus,
} from './api/status'
import './App.css'

type Tone = 'ok' | 'warning' | 'danger'

interface Description {
  badge: string
  detail: string
  tone: Tone
}

function describeServer(result: CheckResult): Description {
  if (result.state === 'ok') {
    return {
      badge: 'Hoạt động',
      detail: 'Máy chủ trả lời bình thường.',
      tone: 'ok',
    }
  }
  if (result.state === 'unavailable') {
    return {
      badge: 'Sự cố',
      detail: `Máy chủ trả về lỗi HTTP ${result.status}.`,
      tone: 'danger',
    }
  }
  return {
    badge: 'Mất kết nối',
    detail: 'Không thể kết nối tới máy chủ.',
    tone: 'danger',
  }
}

function describeDatabase(result: CheckResult): Description {
  if (result.state === 'ok') {
    return {
      badge: 'Sẵn sàng',
      detail: 'Cơ sở dữ liệu sẵn sàng phục vụ.',
      tone: 'ok',
    }
  }
  if (result.state === 'unavailable') {
    const detail =
      result.code === 'service_unavailable'
        ? 'Cơ sở dữ liệu chưa sẵn sàng.'
        : `Dịch vụ chưa sẵn sàng (HTTP ${result.status}).`
    return {
      badge: 'Chưa sẵn sàng',
      detail,
      tone: 'warning',
    }
  }
  return {
    badge: 'Mất kết nối',
    detail: 'Không thể kiểm tra cơ sở dữ liệu.',
    tone: 'danger',
  }
}

interface StatusCardProps {
  title: string
  endpoint: string
  description: Description
}

function StatusCard({ title, endpoint, description }: StatusCardProps) {
  return (
    <article className="status-card" aria-label={title}>
      <div className="status-card-header">
        <div>
          <h2>{title}</h2>
          <p className="endpoint">{endpoint}</p>
        </div>
        <span className={`badge badge-${description.tone}`}>
          {description.badge}
        </span>
      </div>
      <p className="detail">{description.detail}</p>
    </article>
  )
}

interface AppProps {
  initialStatus: SystemStatus
}

export default function App({ initialStatus }: AppProps) {
  const [status, setStatus] = useState(initialStatus)
  const [checking, setChecking] = useState(false)

  async function handleRefresh() {
    setChecking(true)
    try {
      setStatus(await fetchSystemStatus())
    } finally {
      setChecking(false)
    }
  }

  return (
    <main className="page">
      <section className="panel" aria-labelledby="status-title">
        <header className="panel-header">
          <p className="eyebrow">Bảng điều khiển</p>
          <h1 id="status-title">Trạng thái hệ thống</h1>
          <p className="lede">
            Kiểm tra kết nối giữa giao diện, máy chủ Rust và PostgreSQL.
          </p>
        </header>

        <div className="checks">
          <StatusCard
            title="Máy chủ"
            endpoint="/api/health"
            description={describeServer(status.health)}
          />
          <StatusCard
            title="Cơ sở dữ liệu"
            endpoint="/api/ready"
            description={describeDatabase(status.readiness)}
          />
        </div>

        <footer className="actions">
          <button type="button" onClick={handleRefresh} disabled={checking}>
            {checking ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
          </button>
          <p className="hint" role="status" aria-live="polite">
            {checking
              ? 'Đang gọi /api/health và /api/ready…'
              : 'Kết quả được tải trực tiếp từ API.'}
          </p>
        </footer>
      </section>
    </main>
  )
}
