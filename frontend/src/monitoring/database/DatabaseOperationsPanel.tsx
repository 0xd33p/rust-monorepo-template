import type { MonitoringOverview } from '../../api/monitoring'

interface DatabaseOperationsPanelProps {
  overview: MonitoringOverview
}

export default function DatabaseOperationsPanel({
  overview,
}: DatabaseOperationsPanelProps) {
  const operations = overview.database.operations

  return (
    <section
      className="monitoring-panel monitoring-database-operations"
      aria-labelledby="monitoring-database-operations-title"
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">Cơ sở dữ liệu</p>
        <h2 id="monitoring-database-operations-title">
          Thao tác cơ sở dữ liệu
        </h2>
      </div>
      {operations.length === 0 ? (
        <p className="monitoring-empty">
          Chưa có dữ liệu thao tác cơ sở dữ liệu.
        </p>
      ) : (
        <div className="monitoring-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Thao tác</th>
                <th scope="col">Số yêu cầu</th>
                <th scope="col">Độ trễ p50</th>
                <th scope="col">Độ trễ p95</th>
                <th scope="col">Độ trễ p99</th>
                <th scope="col">Số lỗi</th>
              </tr>
            </thead>
            <tbody>
              {operations.map((entry) => (
                <tr
                  key={entry.operation}
                  data-database-operation={entry.operation}
                >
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
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
