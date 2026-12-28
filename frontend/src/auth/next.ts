const notesPath = '/notes'

export function safeNextPath(search: string): string | null {
  const raw = new URLSearchParams(search).get('next')
  if (raw === null) {
    return null
  }
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return null
  }

  let target: URL
  try {
    target = new URL(raw, window.location.origin)
  } catch {
    return null
  }

  if (target.origin !== window.location.origin) {
    return null
  }
  if (
    target.pathname !== notesPath &&
    !target.pathname.startsWith(`${notesPath}/`)
  ) {
    return null
  }

  return `${target.pathname}${target.search}${target.hash}`
}

export function loginPathFor(location: {
  pathname: string
  search: string
  hash: string
}): string {
  const next = `${location.pathname}${location.search}${location.hash}`
  return `/login?${new URLSearchParams({ next }).toString()}`
}
