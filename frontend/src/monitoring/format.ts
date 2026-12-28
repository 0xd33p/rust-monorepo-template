export function formatWindow(window: string): string {
  switch (window) {
    case '5m':
      return '5 phút'
    case '15m':
      return '15 phút'
    case '1h':
      return '1 giờ'
    default:
      return window
  }
}

export function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

export function formatChartTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remaining = total % 60
  if (hours > 0) {
    return `${hours} giờ ${minutes} phút`
  }
  if (minutes > 0) {
    return `${minutes} phút ${remaining} giây`
  }
  return `${remaining} giây`
}

export function formatBytes(bytes: number): string {
  const safe = Math.max(0, bytes)
  if (safe < 1024) {
    return `${Math.round(safe)} B`
  }
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = safe / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`
}
