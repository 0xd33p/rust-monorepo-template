import { acceptancePassword, baseUrl } from './config'

export async function registerUserViaApi(email: string): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      'X-CSRF': '1',
      'Sec-Fetch-Site': 'same-origin',
    },
    body: JSON.stringify({ email, password: acceptancePassword }),
  })
  const body = (await response.json()) as { id?: unknown }
  if (response.status !== 201 || typeof body.id !== 'string') {
    throw new Error(
      `register ${email} failed with ${response.status}: ${JSON.stringify(body)}`,
    )
  }
  return body.id
}
