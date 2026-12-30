import { expect, test } from 'bun:test'
import {
  apiCsp,
  cspProblems,
  hstsValue,
  spaCsp,
  validateApiHeaders,
  validateSpaHeaders,
} from './headers'

const baseSecurityHeaders = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
}

function spaHeaders(extra: Record<string, string> = {}) {
  return {
    ...baseSecurityHeaders,
    'content-security-policy': spaCsp,
    'strict-transport-security': hstsValue,
    ...extra,
  }
}

test('validateSpaHeaders accepts the full contract including HSTS', () => {
  expect(validateSpaHeaders(spaHeaders(), { hsts: true })).toEqual([])
  expect(
    validateSpaHeaders(
      spaHeaders({
        'content-security-policy':
          'frame-ancestors \'none\'; default-src  \'self\'; font-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; object-src \'none\'; base-uri \'self\'; form-action \'self\'',
      }),
      { hsts: true },
    ),
  ).toEqual([])
})

test('validateSpaHeaders reports missing, wrong, extra, and duplicate CSP directives', () => {
  const missing = validateSpaHeaders(
    {
      ...baseSecurityHeaders,
      'strict-transport-security': hstsValue,
    },
    { hsts: true },
  )
  expect(missing.join('\n')).toContain('missing SPA Content-Security-Policy')

  const wrong = validateSpaHeaders(
    spaHeaders({
      'content-security-policy': spaCsp.replace(
        "script-src 'self'",
        "script-src 'self' 'unsafe-inline'",
      ),
    }),
    { hsts: true },
  )
  expect(wrong.join('\n')).toContain(
    'SPA Content-Security-Policy directive "script-src" expected "\'self\'", got "\'self\' \'unsafe-inline\'"',
  )

  const extra = validateSpaHeaders(
    spaHeaders({ 'content-security-policy': `${spaCsp}; worker-src 'self'` }),
    { hsts: true },
  )
  expect(extra.join('\n')).toContain(
    'SPA Content-Security-Policy has unexpected directive "worker-src"',
  )

  const duplicate = validateSpaHeaders(
    spaHeaders({ 'content-security-policy': `${spaCsp}; default-src 'none'` }),
    { hsts: true },
  )
  expect(duplicate.join('\n')).toContain(
    'SPA Content-Security-Policy has duplicate directive "default-src"',
  )
})

test('validateSpaHeaders reports missing or wrong security headers', () => {
  const problems = validateSpaHeaders(
    {
      'content-security-policy': spaCsp,
      'strict-transport-security': hstsValue,
      'x-frame-options': 'SAMEORIGIN',
    },
    { hsts: true },
  )
  expect(problems).toContain(
    'X-Content-Type-Options expected "nosniff", got "(missing)"',
  )
  expect(problems).toContain(
    'Referrer-Policy expected "no-referrer", got "(missing)"',
  )
  expect(problems).toContain(
    'X-Frame-Options expected "DENY", got "SAMEORIGIN"',
  )
})

test('HSTS validation requires a strong max-age and includeSubDomains, and no HSTS is rejected when required absent', () => {
  expect(
    validateSpaHeaders(
      {
        ...baseSecurityHeaders,
        'content-security-policy': spaCsp,
      },
      { hsts: true },
    ),
  ).toContain('missing Strict-Transport-Security')
  expect(
    validateSpaHeaders(
      spaHeaders({ 'strict-transport-security': 'max-age=60' }),
      { hsts: true },
    ).join('\n'),
  ).toContain('Strict-Transport-Security max-age must be at least 31536000')
  expect(
    validateSpaHeaders(
      spaHeaders({ 'strict-transport-security': 'max-age=31536000' }),
      { hsts: true },
    ).join('\n'),
  ).toContain('Strict-Transport-Security must include includeSubDomains')
  expect(validateSpaHeaders(spaHeaders(), { hsts: false })).toContain(
    'Strict-Transport-Security must not be sent in HTTP-only mode, got "max-age=31536000; includeSubDomains"',
  )
  expect(
    validateSpaHeaders(
      { ...baseSecurityHeaders, 'content-security-policy': spaCsp },
      { hsts: false },
    ),
  ).toEqual([])
})

test('validateApiHeaders enforces the backend CSP, headers, and HSTS separately from SPA CSP', () => {
  const headers = {
    ...baseSecurityHeaders,
    'content-security-policy': apiCsp,
    'strict-transport-security': hstsValue,
  }
  expect(validateApiHeaders(headers, { hsts: true })).toEqual([])
  const wrong = validateApiHeaders(
    { ...headers, 'content-security-policy': spaCsp },
    { hsts: true },
  )
  expect(wrong.join('\n')).toContain('API Content-Security-Policy')
  expect(cspProblems(undefined, apiCsp, 'API Content-Security-Policy')).toEqual([
    'missing API Content-Security-Policy',
  ])
})
