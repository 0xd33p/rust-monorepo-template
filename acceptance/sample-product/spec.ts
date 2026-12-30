import { defineProductSpec } from '../../scripts/product/spec'

export const sampleProductSpec = defineProductSpec({
  slug: 'projects',
  name: 'Sample Product',
  pageTitle: 'Sample Product',
  routePath: '/projects',
  routeLabel: 'Dự án',
  permissionCode: 'projects:read',
  permissionLabel: 'Xem dự án',
  permissionDescription: 'Read projects',
  authCopy: {
    loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
    registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
  },
  logo: '/logo-square-light.svg',
  homeLinkLabel: 'Về Sample Product',
})
