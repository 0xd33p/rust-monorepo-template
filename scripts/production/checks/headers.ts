export const spaCsp =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
export const apiCsp = "default-src 'none'; frame-ancestors 'none'"
export const hstsValue = 'max-age=31536000; includeSubDomains'

const securityHeaderRules = [
  { name: 'X-Content-Type-Options', expected: 'nosniff' },
  { name: 'Referrer-Policy', expected: 'no-referrer' },
  { name: 'X-Frame-Options', expected: 'DENY' },
] as const

function headerMap(headers: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>()
  for (const [key, value] of Object.entries(headers)) {
    map.set(key.toLowerCase(), value.trim())
  }
  return map
}

function parseDirectives(value: string): {
  directives: Map<string, string>
  duplicates: string[]
} {
  const directives = new Map<string, string>()
  const duplicates: string[] = []
  for (const rawDirective of value.split(';')) {
    const trimmed = rawDirective.trim()
    if (trimmed.length === 0) {
      continue
    }
    const [rawName, ...tokens] = trimmed.split(/\s+/)
    const name = rawName.toLowerCase()
    const normalizedValue = tokens.join(' ')
    if (directives.has(name)) {
      duplicates.push(name)
    } else {
      directives.set(name, normalizedValue)
    }
  }
  return { directives, duplicates }
}

export function cspProblems(
  actual: string | undefined,
  expected: string,
  label: string,
): string[] {
  if (actual === undefined) {
    return [`missing ${label}`]
  }
  const problems: string[] = []
  const expectedParsed = parseDirectives(expected)
  const actualParsed = parseDirectives(actual)
  for (const name of actualParsed.duplicates) {
    problems.push(`${label} has duplicate directive "${name}"`)
  }
  for (const [name, value] of expectedParsed.directives) {
    const actualValue = actualParsed.directives.get(name)
    if (actualValue === undefined) {
      problems.push(`${label} is missing directive "${name}"`)
    } else if (actualValue !== value) {
      problems.push(
        `${label} directive "${name}" expected "${value}", got "${actualValue}"`,
      )
    }
  }
  for (const name of actualParsed.directives.keys()) {
    if (!expectedParsed.directives.has(name)) {
      problems.push(`${label} has unexpected directive "${name}"`)
    }
  }
  return problems
}

function validateHsts(
  values: Map<string, string>,
  required: boolean,
): string[] {
  const value = values.get('strict-transport-security')
  if (!required) {
    return value === undefined
      ? []
      : [
          `Strict-Transport-Security must not be sent in HTTP-only mode, got "${value}"`,
        ]
  }
  if (value === undefined) {
    return ['missing Strict-Transport-Security']
  }
  const problems: string[] = []
  const tokens = value.split(';').map((token) => token.trim()).filter(Boolean)
  const maxAgeToken = tokens.find((token) =>
    token.toLowerCase().startsWith('max-age='),
  )
  const maxAge = maxAgeToken
    ? Number(maxAgeToken.slice('max-age='.length).trim())
    : Number.NaN
  if (!Number.isInteger(maxAge) || maxAge < 31_536_000) {
    problems.push(
      `Strict-Transport-Security max-age must be at least 31536000, got "${value}"`,
    )
  }
  if (
    !tokens.some((token) => token.toLowerCase() === 'includesubdomains')
  ) {
    problems.push(
      `Strict-Transport-Security must include includeSubDomains, got "${value}"`,
    )
  }
  return problems
}

function validateCommonHeaders(values: Map<string, string>): string[] {
  const problems: string[] = []
  for (const rule of securityHeaderRules) {
    const actual = values.get(rule.name.toLowerCase())
    if (actual === undefined) {
      problems.push(`${rule.name} expected "${rule.expected}", got "(missing)"`)
    } else if (actual.toLowerCase() !== rule.expected.toLowerCase()) {
      problems.push(
        `${rule.name} expected "${rule.expected}", got "${actual}"`,
      )
    }
  }
  return problems
}

export interface HeaderValidationOptions {
  hsts: boolean
}

export function validateSpaHeaders(
  headers: Record<string, string>,
  options: HeaderValidationOptions,
): string[] {
  const values = headerMap(headers)
  return [
    ...cspProblems(
      values.get('content-security-policy'),
      spaCsp,
      'SPA Content-Security-Policy',
    ),
    ...validateCommonHeaders(values),
    ...validateHsts(values, options.hsts),
  ]
}

export function validateApiHeaders(
  headers: Record<string, string>,
  options: HeaderValidationOptions,
): string[] {
  const values = headerMap(headers)
  return [
    ...cspProblems(
      values.get('content-security-policy'),
      apiCsp,
      'API Content-Security-Policy',
    ),
    ...validateCommonHeaders(values),
    ...validateHsts(values, options.hsts),
  ]
}
