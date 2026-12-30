import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = fileURLToPath(new URL('..', import.meta.url)).replace(
  /\/$/,
  '',
)
export const artifactsDir = join(repoRoot, 'acceptance', 'artifacts')
export const logsDir = join(artifactsDir, 'logs')
export const screenshotsDir = join(artifactsDir, 'screenshots')
export const tracesDir = join(artifactsDir, 'traces')
export const videosDir = join(artifactsDir, 'videos')

export const baseUrl = 'http://127.0.0.1:5173'
export const backendUrl = 'http://127.0.0.1:3000'
export const mailpitUrl = 'http://127.0.0.1:8025'
export const acceptanceDatabaseName = 'starter_acceptance'
export const databaseUrl = `postgres://starter:starter@127.0.0.1:5432/${acceptanceDatabaseName}`
export const acceptancePassword = 'acceptance password 2026'

export const desktopViewport = { width: 1440, height: 900 } as const
export const mobileViewport = { width: 390, height: 844 } as const

export const viewports = [
  { label: '390', ...mobileViewport },
  { label: '1440', ...desktopViewport },
] as const

export type Viewport = (typeof viewports)[number]

export const templatePermissionCodes = [
  'monitoring:read',
  'roles:manage',
] as const

export const messages = {
  registerHeading: 'Đăng ký',
  loginHeading: 'Đăng nhập',
  setupHeading: 'Thiết lập ban đầu',
  setupDescription:
    'Tạo tài khoản quản trị đầu tiên để bắt đầu sử dụng ứng dụng.',
  setupSubmit: 'Hoàn tất thiết lập',
  setupConfirmMismatch:
    'Mật khẩu xác nhận không khớp. Vui lòng nhập lại.',
  invalidEmail:
    'Vui lòng nhập một địa chỉ email hợp lệ.',
  invalidPassword:
    'Mật khẩu cần từ 15 đến 128 ký tự và không nằm trong danh sách mật khẩu phổ biến.',
  invalidCredentials:
    'Email hoặc mật khẩu không đúng. Vui lòng thử lại.',
  forgotLink: 'Quên mật khẩu?',
  forgotHeading: 'Quên mật khẩu',
  forgotDescription:
    'Nhập email của bạn để nhận liên kết đặt lại mật khẩu.',
  forgotSubmit: 'Gửi liên kết đặt lại mật khẩu',
  forgotLoading: 'Đang gửi…',
  forgotSent:
    'Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.',
  forgotBack: 'Quay lại đăng nhập',
  forgotUnavailable:
    'Chức năng gửi email đặt lại mật khẩu chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
  passwordResetEmailSubject: 'Đặt lại mật khẩu tài khoản của bạn',
  resetHeading: 'Đặt lại mật khẩu',
  resetNewPasswordLabel: 'Mật khẩu mới',
  resetConfirmLabel: 'Xác nhận mật khẩu mới',
  resetSubmit: 'Đặt lại mật khẩu',
  resetLoading: 'Đang đặt lại…',
  resetSuccess:
    'Mật khẩu đã được đặt lại. Vui lòng đăng nhập bằng mật khẩu mới.',
  resetInvalidToken:
    'Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu email mới.',
  resetRequestNew: 'Yêu cầu email đặt lại mật khẩu mới',
  resetBack: 'Quay lại đăng nhập',
  resetRequirement: 'Từ 15 đến 128 ký tự.',
  verifyHeading: 'Xác minh email',
  verifySuccess: 'Email của bạn đã được xác minh.',
  verifyInvalidLink:
    'Liên kết xác minh email không hợp lệ, đã hết hạn hoặc đã được sử dụng.',
  verifyBack: 'Quay lại đăng nhập',
  verifyEmailSubject: 'Xác minh địa chỉ email của bạn',
  verifyEmailLifetime: '24 giờ',
  verificationNotice:
    'Email của bạn chưa được xác minh. Vui lòng kiểm tra hộp thư và xác minh email.',
  resendVerification: 'Gửi lại email xác minh',
  resendVerificationSending: 'Đang gửi…',
  resendVerificationSent:
    'Đã gửi lại email xác minh. Vui lòng kiểm tra hộp thư của bạn.',
  resendVerificationUnavailable:
    'Chức năng gửi email xác minh chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
  resendVerificationError:
    'Không thể gửi lại email xác minh. Vui lòng thử lại.',
  changeLink: 'Đổi mật khẩu',
  changeHeading: 'Đổi mật khẩu',
  changeDescription:
    'Nhập mật khẩu hiện tại và mật khẩu mới cho tài khoản của bạn.',
  changeCurrentLabel: 'Mật khẩu hiện tại',
  changeNewLabel: 'Mật khẩu mới',
  changeConfirmLabel: 'Xác nhận mật khẩu mới',
  changeSubmit: 'Đổi mật khẩu',
  changeLoading: 'Đang đổi…',
  changeSuccess:
    'Mật khẩu đã được đổi. Các phiên đăng nhập khác đã được đăng xuất. Vui lòng sử dụng mật khẩu mới trên các thiết bị khác.',
  invalidCurrentPassword: 'Mật khẩu hiện tại không đúng. Vui lòng thử lại.',
  rateLimited:
    'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.',
  sessionExpired: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  serverError: 'Máy chủ gặp sự cố. Vui lòng thử lại.',
  signOut: 'Đăng xuất',
  signOutLoading: 'Đang đăng xuất…',
  productNavLabel: 'Điều hướng sản phẩm',
  sidebarToggleLabel: 'Ẩn hiện thanh điều hướng',
  userMenuLabel: 'Mở menu tài khoản',
  adminLoginHeading: 'Đăng nhập quản trị',
  adminLoginSubmit: 'Đăng nhập quản trị',
  adminLoginDescription:
    'Nhập lại email và mật khẩu để mở khu vực quản trị hệ thống.',
  adminNavLabel: 'Khu vực quản trị',
  adminNavRoles: 'Vai trò & quyền',
  adminNavUsers: 'Người dùng',
  adminForbidden:
    'Tài khoản này không có quyền truy cập khu vực quản trị.',
  adminRolesPageHeading: 'Vai trò & quyền',
  adminUsersPageHeading: 'Người dùng',
  monitoringNav: 'Giám sát',
  monitoringHeading: 'Giám sát',
  monitoringStatusLabel: 'Trạng thái hệ thống',
  monitoringStable: 'Hệ thống ổn định',
  monitoringAlertsHeading: 'Cảnh báo hệ thống',
  monitoringAlertsStable: 'Ổn định',
  monitoringAlertsStableCopy:
    'Không có cảnh báo. Hệ thống đang trong ngưỡng an toàn.',
  monitoringAlertWarning: 'Cảnh báo',
  monitoringAlertCritical: 'Nghiêm trọng',
  monitoringAlertHigh5xx: 'Tỷ lệ lỗi 5xx vượt 5%.',
  monitoringAlertBackgroundFailed:
    'Tác vụ nền Dọn phiên hết hạn đang lỗi.',
  monitoringAlertDatabaseUnavailable: 'Cơ sở dữ liệu không sẵn sàng.',
  monitoringUpdatedLabel: 'Cập nhật lần cuối',
  monitoringKpiLabels: [
    'Tốc độ yêu cầu',
    'Độ trễ p50',
    'Độ trễ p95',
    'Độ trễ p99',
    'Tỷ lệ lỗi 5xx',
    'Yêu cầu đang xử lý',
    'Số yêu cầu bị giới hạn 429',
  ],
  monitoringAuthHeading: 'Kết quả xác thực',
  monitoringAuthLabels: [
    'Đăng nhập thành công',
    'Đăng nhập thất bại',
    'Tạm khóa đăng nhập',
    'Bị giới hạn tần suất',
    'Đăng ký tài khoản',
    'Hoàn tất thiết lập',
    'Từ chối CSRF',
  ],
  monitoringBackgroundHeading: 'Trạng thái tác vụ nền',
  monitoringSessionCleanupLabel: 'Dọn phiên hết hạn',
  monitoringBackgroundPending: 'Đang chờ',
  monitoringBackgroundHealthy: 'Bình thường',
  monitoringBackgroundError: 'Lỗi',
  monitoringTaskLastSuccessLabel: 'Lần thành công gần nhất',
  monitoringTaskDurationLabel: 'Thời gian xử lý gần nhất',
  monitoringTaskFailuresLabel: 'Số lần lỗi liên tiếp',
  monitoringBackgroundEmpty: 'Chưa có dữ liệu tác vụ nền.',
  monitoringDatabaseOperationsHeading: 'Thao tác cơ sở dữ liệu',
  monitoringDatabaseOperationsEmpty:
    'Chưa có dữ liệu thao tác cơ sở dữ liệu.',
  monitoringEndpointsHeading: 'Hiệu năng theo điểm cuối',
  monitoringChartsHeading: 'Biểu đồ theo thời gian',
  monitoringChartTitles: [
    'Lưu lượng yêu cầu',
    'Độ trễ theo phân vị',
    'CPU tiến trình',
    'Bộ nhớ thường trú',
    'Tỷ lệ sử dụng nhóm kết nối',
  ],
  monitoringChartEmpty: 'Chưa có dữ liệu biểu đồ.',
  monitoringWindowGroup: 'Khoảng thời gian',
  monitoringWindow5m: '5 phút',
  monitoringWindow15m: '15 phút',
  monitoringWindow1h: '1 giờ',
  monitoringKpiWindow: 'Cửa sổ:',
  monitoringResourcesHeading: 'Tiến trình và cơ sở dữ liệu',
  monitoringProcessHeading: 'Tiến trình máy chủ',
  monitoringDatabaseHeading: 'Nhóm kết nối cơ sở dữ liệu',
  monitoringCpuLabel: 'CPU tiến trình',
  monitoringMemoryLabel: 'Bộ nhớ thường trú',
  monitoringThreadsLabel: 'Số luồng',
  monitoringOpenFdsLabel: 'Tệp đang mở',
  monitoringPoolUsageLabel: 'Tỷ lệ sử dụng nhóm kết nối',
  monitoringPoolActiveLabel: 'Kết nối đang hoạt động',
  monitoringPoolIdleLabel: 'Kết nối đang rảnh',
  monitoringPoolMaxLabel: 'Kết nối tối đa',
  monitoringUnavailable: 'Không có dữ liệu',
  monitoringPause: 'Tạm dừng tự động làm mới',
  monitoringResume: 'Tiếp tục tự động làm mới',
  monitoringRefresh: 'Làm mới ngay',
  monitoringLoading: 'Đang tải dữ liệu giám sát…',
  monitoringErrorHeading: 'Không thể tải dữ liệu giám sát',
  monitoringRetry: 'Thử lại',
  monitoringStalePrefix: 'Dữ liệu có thể đã cũ',
  monitoringEmpty: 'Chưa có dữ liệu hiệu năng theo điểm cuối.',
  adminRolesHeading: 'Danh sách vai trò',
  adminPermissionsHeading: 'Danh mục quyền',
  adminMonitoringReadLabel: 'Xem giám sát',
  adminRoleNameLabel: 'Tên vai trò',
  adminRoleNameHint:
    'Từ 1 đến 64 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
  adminCreateSubmit: 'Tạo vai trò',
  adminUpdateSubmit: 'Lưu thay đổi',
  adminBuiltinBadge: 'Hệ thống',
  adminCustomBadge: 'Tùy chỉnh',
  adminInvalidRoleName:
    'Tên vai trò cần từ 1 đến 64 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
  adminDeleteConfirm: 'Xóa vai trò này?',
  adminConfirmDelete: 'Xác nhận xóa',
  adminUserSearchLabel: 'Tìm theo email',
  adminUserSearchRequired: 'Vui lòng nhập email cần tìm.',
  adminUserSearchSubmit: 'Tìm người dùng',
  adminSaveRoles: 'Lưu vai trò',
  adminOwnerBadge: 'Chủ sở hữu được bảo vệ',
  adminUserSaved: 'Đã lưu quyền cho người dùng này.',
  adminProtectedOwnerError:
    'Không thể xóa quyền quản trị hoặc xóa tài khoản chủ sở hữu được bảo vệ.',
  adminLastAdminError:
    'Không thể bỏ quyền roles:manage khỏi người dùng cuối cùng có quyền này.',
} as const

export function relativeArtifact(path: string): string {
  return path.slice(repoRoot.length + 1)
}
