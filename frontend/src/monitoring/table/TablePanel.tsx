import type { ReactNode } from 'react'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

interface TablePanelProps {
  id: string
  table: string
  eyebrow: string
  title: string
  emptyMessage: string
  isEmpty: boolean
  headers: ReactNode
  children: ReactNode
}

export default function TablePanel({
  id,
  table,
  eyebrow,
  title,
  emptyMessage,
  isEmpty,
  headers,
  children,
}: TablePanelProps) {
  return (
    <Card
      data-table-panel={table}
      role="region"
      aria-labelledby={id}
    >
      <CardHeader>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {eyebrow}
        </p>
        <CardTitle
          id={id}
          role="heading"
          aria-level={2}
          className="text-xl font-semibold"
        >
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <Table data-table={table} className="min-w-[720px]">
            <TableHeader>
              <TableRow>{headers}</TableRow>
            </TableHeader>
            <TableBody>{children}</TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
