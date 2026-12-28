import { isUnauthorized } from '../api/client'
import type { MonitoringOverview } from '../api/monitoring'
import { monitoringErrorMessage } from './messages'

export const MONITORING_POLL_INTERVAL_MS = 5000

export interface MonitoringSnapshot {
  status: 'loading' | 'ready' | 'error'
  overview: MonitoringOverview | null
  stale: boolean
  paused: boolean
  error: string | null
}

type Listener = () => void

export class MonitoringPoller {
  private readonly fetchOverview: () => Promise<MonitoringOverview>
  private readonly onUnauthorized: () => void
  private readonly intervalMs: number
  private readonly listeners = new Set<Listener>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight = false
  private expired = false
  private snapshot: MonitoringSnapshot = {
    status: 'loading',
    overview: null,
    stale: false,
    paused: false,
    error: null,
  }

  constructor(
    fetchOverview: () => Promise<MonitoringOverview>,
    onUnauthorized: () => void,
    intervalMs = MONITORING_POLL_INTERVAL_MS,
  ) {
    this.fetchOverview = fetchOverview
    this.onUnauthorized = onUnauthorized
    this.intervalMs = intervalMs
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1 && !this.expired) {
      void this.refresh()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        this.clearTimer()
      }
    }
  }

  getSnapshot = (): MonitoringSnapshot => this.snapshot

  pause = (): void => {
    if (this.snapshot.paused) {
      return
    }
    this.clearTimer()
    this.update({ paused: true })
  }

  resume = (): void => {
    if (!this.snapshot.paused) {
      return
    }
    this.update({ paused: false })
    void this.refresh()
  }

  retry = (): void => {
    void this.refresh()
  }

  private async refresh(): Promise<void> {
    if (this.inFlight || this.expired) {
      return
    }
    this.inFlight = true
    if (this.snapshot.overview === null && this.snapshot.status === 'error') {
      this.update({ status: 'loading', error: null, stale: false })
    }
    try {
      const overview = await this.fetchOverview()
      this.update({
        status: 'ready',
        overview,
        stale: false,
        error: null,
      })
    } catch (error) {
      if (isUnauthorized(error)) {
        this.expired = true
        this.clearTimer()
        this.onUnauthorized()
        return
      }
      const message = monitoringErrorMessage(error)
      if (this.snapshot.overview !== null) {
        this.update({ stale: true, error: message })
      } else {
        this.update({ status: 'error', stale: false, error: message })
      }
    } finally {
      this.inFlight = false
      this.scheduleNext()
    }
  }

  private scheduleNext(): void {
    this.clearTimer()
    if (
      this.listeners.size === 0 ||
      this.snapshot.paused ||
      this.expired
    ) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.refresh()
    }, this.intervalMs)
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private update(patch: Partial<MonitoringSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) {
      listener()
    }
  }
}
