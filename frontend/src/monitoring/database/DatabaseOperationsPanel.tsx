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
      className="monitoring-database-operations"
      eyebrow="Cơ sở dữ liệu"
      title="Thao tác cơ sở dữ liệu"
      emptyMessage="Chưa có dữ liệu thao tác cơ sở dữ liệu."
      isEmpty={operations.length === 0}
      headers={
        <>
          <th scope="col">Thao tác</th>
          <th scope="col">Số yêu cầu</th>
          <th scope="col">Độ trễ p50</th>
          <th scope="col">Độ trễ p95</th>
          <th scope="col">Độ trễ p99</th>
          <th scope="col">Số lỗi</th>
        </>
      }
    >
      {operations.map((entry) => (
        <tr key={entry.operation} data-database-operation={entry.operation}>
          <td>
            <code>{entry.operation}</code>
          </td>
          <td>{entry.requests}</td>
          <td>{entry.latency_ms.p50.toFixed(1)} ms</td>
          <td>{entry.latency_ms.p95.toFixed(1)} ms</td>
          <td>{entry.latency_ms.p99.toFixed(1)} ms</td>
          <td>{entry.errors}</td>
        </tr>
      ))}
    </TablePanel>
  )
}
