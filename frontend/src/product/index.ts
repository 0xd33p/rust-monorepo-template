import { defineProductModule } from '../routing'
import NotesPage from './notes/NotesPage'

export const product = defineProductModule({
  name: 'Sổ ghi chú',
  pageTitle: 'Sổ ghi chú',
  logo: '/logo-square-light.svg',
  homePath: '/notes',
  permissionLabels: {
    'notes:create': 'Tạo ghi chú',
    'notes:read': 'Xem ghi chú',
    'notes:update': 'Sửa ghi chú',
    'notes:delete': 'Xóa ghi chú',
  },
  authCopy: {
    loginDescription:
      'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.',
    registerDescription:
      'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
  },
  routes: [{ path: '/notes', label: 'Ghi chú', component: NotesPage }],
})
