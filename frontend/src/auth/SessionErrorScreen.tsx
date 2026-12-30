import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useProduct } from '../productContext'
import AuthLayout from './AuthLayout'

interface SessionErrorScreenProps {
  message: string
  retrying: boolean
  onRetry: () => void
  eyebrow?: string
  title?: string
}

export default function SessionErrorScreen({
  message,
  retrying,
  onRetry,
  eyebrow,
  title = 'Không thể kiểm tra phiên đăng nhập',
}: SessionErrorScreenProps) {
  const product = useProduct()
  return (
    <AuthLayout
      labelledBy="session-error-title"
      brandLabel={eyebrow ?? product.name}
    >
      <Card>
        <CardHeader>
          <CardTitle
            id="session-error-title"
            role="heading"
            aria-level={1}
          >
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CardDescription role="alert">{message}</CardDescription>
          <Button
            type="button"
            className="w-full"
            disabled={retrying}
            aria-busy={retrying ? true : undefined}
            onClick={onRetry}
          >
            {retrying ? 'Đang thử lại…' : 'Thử lại'}
          </Button>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
