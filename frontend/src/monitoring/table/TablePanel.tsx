import type { ReactNode } from 'react'

interface TablePanelProps {
  id: string
  className: string
  eyebrow: string
  title: string
  emptyMessage: string
  isEmpty: boolean
  headers: ReactNode
  children: ReactNode
}

export default function TablePanel({
  id,
  className,
  eyebrow,
  title,
  emptyMessage,
  isEmpty,
  headers,
  children,
}: TablePanelProps) {
  return (
    <section
      className={`monitoring-panel ${className}`}
      aria-labelledby={id}
    >
      <div className="monitoring-section-heading">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={id}>{title}</h2>
      </div>
      {isEmpty ? (
        <p className="monitoring-empty">{emptyMessage}</p>
      ) : (
        <div className="monitoring-table-wrap">
          <table>
            <thead>
              <tr>{headers}</tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
