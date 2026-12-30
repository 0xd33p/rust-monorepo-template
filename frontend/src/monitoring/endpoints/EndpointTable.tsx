import { Badge } from '@/components/ui/badge'
import { TableCell, TableHead, TableRow } from '@/components/ui/table'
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
      table="endpoints"
      eyebrow="Theo điểm cuối"
      title="Hiệu năng theo điểm cuối"
      emptyMessage="Chưa có dữ liệu hiệu năng theo điểm cuối."
      isEmpty={endpoints.length === 0}
      headers={
        <>
          <TableHead scope="col">Phương thức</TableHead>
          <TableHead scope="col">Đường dẫn</TableHead>
          <TableHead scope="col">Số yêu cầu</TableHead>
          <TableHead scope="col">Độ trễ p95</TableHead>
          <TableHead scope="col">Tỷ lệ 5xx</TableHead>
          <TableHead scope="col">Số yêu cầu 429</TableHead>
        </>
      }
    >
      {endpoints.map((endpoint) => (
        <TableRow key={`${endpoint.method}-${endpoint.route}`}>
          <TableCell>
            <Badge variant="secondary">{endpoint.method}</Badge>
          </TableCell>
          <TableCell>
            <code className="text-xs">{endpoint.route}</code>
          </TableCell>
          <TableCell>{endpoint.requests}</TableCell>
          <TableCell>{endpoint.p95_latency_ms.toFixed(1)} ms</TableCell>
          <TableCell>{(endpoint.rate_5xx * 100).toFixed(2)}%</TableCell>
          <TableCell>{endpoint.count_429}</TableCell>
        </TableRow>
      ))}
    </TablePanel>
  )
}
