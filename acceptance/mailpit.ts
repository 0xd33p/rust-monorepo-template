import { mailpitUrl } from './config'
import { sleep } from './process'

export interface MailpitAddress {
  Name: string
  Address: string
}

export interface MailpitMessageSummary {
  ID: string
  To: MailpitAddress[]
  Subject: string
  Created: string
}

export interface MailpitMessage extends MailpitMessageSummary {
  Text: string
  HTML: string
}

interface MailpitSearchResponse {
  total: number
  messages: MailpitMessageSummary[]
}

async function mailpitRequest(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${mailpitUrl}${path}`, {
      ...init,
      signal: AbortSignal.timeout(2_000),
    })
  } catch (error) {
    throw new Error(
      `Mailpit request ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!response.ok) {
    throw new Error(`Mailpit request ${path} returned HTTP ${response.status}`)
  }
  return response
}

export async function clearMailpit(): Promise<void> {
  await mailpitRequest('/api/v1/messages', { method: 'DELETE' })
}

export async function listMessagesForRecipient(
  recipient: string,
): Promise<MailpitMessageSummary[]> {
  const query = `to:"${recipient}"`
  const response = await mailpitRequest(
    `/api/v1/search?${new URLSearchParams({ query }).toString()}`,
  )
  const body = (await response.json()) as MailpitSearchResponse
  return body.messages
}

function newestMessage(
  messages: MailpitMessageSummary[],
): MailpitMessageSummary | undefined {
  return [...messages].sort(
    (left, right) => Date.parse(right.Created) - Date.parse(left.Created),
  )[0]
}

export async function waitForMessageForRecipient(
  recipient: string,
  matches: (message: MailpitMessageSummary) => boolean,
  timeoutMs = 15_000,
): Promise<MailpitMessage> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no matching message found'
  while (Date.now() < deadline) {
    try {
      const messages = (await listMessagesForRecipient(recipient)).filter(matches)
      const message = newestMessage(messages)
      if (message) {
        const response = await mailpitRequest(
          `/api/v1/message/${encodeURIComponent(message.ID)}`,
        )
        return (await response.json()) as MailpitMessage
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await sleep(150)
  }
  throw new Error(
    `no matching Mailpit message for ${recipient} within ${timeoutMs}ms (${lastError})`,
  )
}

export async function waitForLatestMessageForRecipient(
  recipient: string,
  timeoutMs = 15_000,
): Promise<MailpitMessage> {
  return waitForMessageForRecipient(recipient, () => true, timeoutMs)
}

export async function waitForNewMessageForRecipient(
  recipient: string,
  previousMessageId: string,
  timeoutMs = 15_000,
): Promise<MailpitMessage> {
  return waitForMessageForRecipient(
    recipient,
    (message) => message.ID !== previousMessageId,
    timeoutMs,
  )
}

export function resetLinkFromMessage(message: MailpitMessage): string {
  const match = message.Text.match(
    /https?:\/\/[^\s]+\/reset-password#token=[A-Za-z0-9_-]+/,
  )
  if (!match) {
    throw new Error(`reset link missing from email body: ${message.Text}`)
  }
  return match[0]
}

export function resetTokenFromMessage(message: MailpitMessage): string {
  const link = resetLinkFromMessage(message)
  const token = link.split('#token=')[1]
  if (!token) {
    throw new Error(`reset token missing from link: ${link}`)
  }
  return token
}

export function verificationLinkFromMessage(message: MailpitMessage): string {
  const match = message.Text.match(
    /https?:\/\/[^\s]+\/verify-email#token=[A-Za-z0-9_-]+/,
  )
  if (!match) {
    throw new Error(`verification link missing from email body: ${message.Text}`)
  }
  return match[0]
}

export function verificationTokenFromMessage(message: MailpitMessage): string {
  const link = verificationLinkFromMessage(message)
  const token = link.split('#token=')[1]
  if (!token) {
    throw new Error(`verification token missing from link: ${link}`)
  }
  return token
}
