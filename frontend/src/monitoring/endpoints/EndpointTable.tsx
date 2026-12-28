import type { MonitoringOverview } from '../../api/monitoring'

interface EndpointTableProps {
  overview: MonitoringOverview
}

export default function EndpointTable({ overview }: EndpointTableProps) {
  return (
    <section
      className="monitoring-panel monitoring-endpoints"
      aria-labelledby="monitoring-endpoints-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Theo điểm cuối</p>
        <h2 id="monitoring-endpoints-title">Hiệu năng theo điểm cuối</h2>
      </div>
      {overview.endpoints.length === 0 ? (
        <p className="monitoring-empty">
          Chưa có dữ liệu hiệu năng theo điểm cuối.
        </p>
      ) : (
        <div className="monitoring-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Phương thức</th>
                <th scope="col">Đường dẫn</th>
                <th scope="col">Số yêu cầu</th>
                <th scope="col">Độ trễ p95</th>
                <th scope="col">Tỷ lệ 5xx</th>
                <th scope="col">Số yêu cầu 429</th>
              </tr>
            </thead>
            <tbody>
              {overview.endpoints.map((endpoint) => (
                <tr key={`${endpoint.method}-${endpoint.route}`}>
                  <td>
                    <span className="monitoring-method">{endpoint.method}</span>
                  </td>
                  <td>
                    <code>{endpoint.route}</code>
                  </td>
                  <td>{endpoint.requests}</td>
                  <td>{endpoint.p95_latency_ms.toFixed(1)} ms</td>
                  <td>{(endpoint.rate_5xx * 100).toFixed(2)}%</td>
                  <td>{endpoint.count_429}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
