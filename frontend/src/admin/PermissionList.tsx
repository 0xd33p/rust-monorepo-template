import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { PermissionEntry } from '../api/admin'
import { useProduct } from '../productContext'
import { permissionLabel } from './permissionLabels'

interface PermissionListProps {
  permissions: PermissionEntry[]
}

export default function PermissionList({ permissions }: PermissionListProps) {
  const { permissionLabels } = useProduct()
  return (
    <section aria-labelledby="permissions-title">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Quyền
          </p>
          <CardTitle
            id="permissions-title"
            role="heading"
            aria-level={2}
            className="text-xl font-semibold"
          >
            Danh mục quyền
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quyền</TableHead>
                <TableHead>Mã</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {permissions.map((permission) => (
                <TableRow key={permission.code}>
                  <TableCell className="font-medium whitespace-normal">
                    {permissionLabel(
                      permission.code,
                      permission.description,
                      permissionLabels,
                    )}
                  </TableCell>
                  <TableCell>
                    <code className="text-xs text-muted-foreground">
                      {permission.code}
                    </code>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </section>
  )
}
