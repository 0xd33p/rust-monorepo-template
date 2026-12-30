import { TableCell, TableHead, TableRow } from '@/components/ui/table'
import type { MonitoringOverview } from '../../api/monitoring'
import TablePanel from '../table/TablePanel'

interface DatabaseOperationsPanelProps {
  overview: MonitoringOverview
}

export default function DatabaseOperationsPanel({
  overview,
}: DatabaseOperationsPanelProps) {
  const operations = overview.database.operations

  return (
    <TablePanel
      id="monitoring-database-operations-title"
      table="database-operations"
      eyebrow="Cơ sở dữ liệu"
      title="Thao tác cơ sở dữ liệu"
      emptyMessage="Chưa có dữ liệu thao tác cơ sở dữ liệu."
      isEmpty={operations.length === 0}
      headers={
        <>
          <TableHead scope="col">Thao tác</TableHead>
          <TableHead scope="col">Số yêu cầu</TableHead>
          <TableHead scope="col">Độ trễ p50</TableHead>
          <TableHead scope="col">Độ trễ p95</TableHead>
          <TableHead scope="col">Độ trễ p99</TableHead>
          <TableHead scope="col">Số lỗi</TableHead>
        </>
      }
    >
      {operations.map((entry) => (
        <TableRow key={entry.operation} data-database-operation={entry.operation}>
          <TableCell>
            <code className="text-xs">{entry.operation}</code>
          </TableCell>
          <TableCell>{entry.requests}</TableCell>
          <TableCell>{entry.latency_ms.p50.toFixed(1)} ms</TableCell>
          <TableCell>{entry.latency_ms.p95.toFixed(1)} ms</TableCell>
          <TableCell>{entry.latency_ms.p99.toFixed(1)} ms</TableCell>
          <TableCell>{entry.errors}</TableCell>
        </TableRow>
      ))}
    </TablePanel>
  )
}
