import type { MonitoringOverview } from '../../api/monitoring'
import TablePanel from '../table/TablePanel'

interface EndpointTableProps {
  overview: MonitoringOverview
}

export default function EndpointTable({ overview }: EndpointTableProps) {
  const endpoints = overview.endpoints
  return (
    <TablePanel
      id="monitoring-endpoints-title"
      className="monitoring-endpoints"
      eyebrow="Theo điểm cuối"
      title="Hiệu năng theo điểm cuối"
      emptyMessage="Chưa có dữ liệu hiệu năng theo điểm cuối."
      isEmpty={endpoints.length === 0}
      headers={
        <>
          <th scope="col">Phương thức</th>
          <th scope="col">Đường dẫn</th>
          <th scope="col">Số yêu cầu</th>
          <th scope="col">Độ trễ p95</th>
          <th scope="col">Tỷ lệ 5xx</th>
          <th scope="col">Số yêu cầu 429</th>
        </>
      }
    >
      {endpoints.map((endpoint) => (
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
    </TablePanel>
  )
}
