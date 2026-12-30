import { messages as templateMessages } from '../config'

export {
  acceptancePassword,
  baseUrl,
  desktopViewport,
  viewports,
  type Viewport,
} from '../config'

export const productConfig = {
  name: 'Sổ ghi chú',
  pageTitle: 'Sổ ghi chú',
  logo: '/logo-square-light.svg',
  homePath: '/notes',
  homeLinkLabel: 'Về Sổ ghi chú',
  routeLabels: {
    '/notes': 'Ghi chú',
  },
  permissionCodes: [
    'notes:create',
    'notes:delete',
    'notes:read',
    'notes:update',
  ],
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
} as const

export const messages = {
  ...templateMessages,
  notesNavLabel: 'Ghi chú',
  notesListLabel: 'Danh sách ghi chú',
  notesHeading: 'Tạo ghi chú',
  notesTitleLabel: 'Tiêu đề',
  notesTitleHint:
    'Từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
  notesBodyLabel: 'Nội dung',
  notesBodyHint: 'Tối đa 10.000 ký tự. Nội dung có thể để trống.',
  notesCreateSubmit: 'Tạo ghi chú',
  notesCreateLoading: 'Đang lưu…',
  emptyNotesHeading: 'Chưa có ghi chú nào',
  invalidTitle:
    'Tiêu đề cần từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
  invalidBody: 'Nội dung không được vượt quá 10.000 ký tự.',
  notesNoAccessCopy:
    'Hãy liên hệ quản trị viên để được cấp quyền ghi chú phù hợp.',
  adminNoAccessHeading:
    'Tài khoản của bạn không có quyền sử dụng Sổ ghi chú',
} as const
