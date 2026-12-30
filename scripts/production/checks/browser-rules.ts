export function isExpectedConsoleError(
  message: string,
  locationUrl: string | undefined,
): boolean {
  if (
    !/^Failed to load resource: the server responded with a status of 401\b/.test(
      message,
    )
  ) {
    return false
  }
  if (!locationUrl) {
    return false
  }
  try {
    return new URL(locationUrl).pathname === '/api/auth/me'
  } catch {
    return false
  }
}
