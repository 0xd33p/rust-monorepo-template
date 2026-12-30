import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default function AdminDenied() {
  return (
    <section role="alert" className="mx-auto w-full max-w-[720px]">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Quyền truy cập
          </p>
          <CardTitle
            id="admin-denied-title"
            role="heading"
            aria-level={1}
            className="text-2xl font-semibold"
          >
            Không có quyền truy cập
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Tài khoản của bạn không có quyền xem mục này. Hãy chọn mục được phép
            trong thanh điều hướng quản trị.
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
