import { isUnauthorized } from '../api/client'
import type { MonitoringOverview, MonitoringWindow } from '../api/monitoring'
import { monitoringErrorMessage } from './messages'

export const MONITORING_POLL_INTERVAL_MS = 5000
export const MONITORING_REQUEST_TIMEOUT_MS = 10_000

export interface MonitoringSnapshot {
  status: 'loading' | 'ready' | 'error'
  overview: MonitoringOverview | null
  stale: boolean
  paused: boolean
  error: string | null
  window: MonitoringWindow
}

type Listener = () => void

export class MonitoringPoller {
  private readonly fetchOverview: (
    window: MonitoringWindow,
    signal?: AbortSignal,
  ) => Promise<MonitoringOverview>
  private readonly onUnauthorized: () => void
  private readonly intervalMs: number
  private readonly requestTimeoutMs: number
  private readonly listeners = new Set<Listener>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight = false
  private pendingRefresh = false
  private expired = false
  private requestedWindow: MonitoringWindow = '5m'
  private snapshot: MonitoringSnapshot = {
    status: 'loading',
    overview: null,
    stale: false,
    paused: false,
    error: null,
    window: '5m',
  }

  constructor(
    fetchOverview: (
      window: MonitoringWindow,
      signal?: AbortSignal,
    ) => Promise<MonitoringOverview>,
    onUnauthorized: () => void,
    intervalMs = MONITORING_POLL_INTERVAL_MS,
    requestTimeoutMs = MONITORING_REQUEST_TIMEOUT_MS,
  ) {
    this.fetchOverview = fetchOverview
    this.onUnauthorized = onUnauthorized
    this.intervalMs = intervalMs
    this.requestTimeoutMs = requestTimeoutMs
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1 && !this.expired) {
      this.triggerRefresh(false)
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
    this.triggerRefresh(true)
  }

  retry = (): void => {
    this.triggerRefresh(true)
  }

  setWindow = (window: MonitoringWindow): void => {
    if (window === this.requestedWindow) {
      return
    }
    this.requestedWindow = window
    this.update({ window })
    this.clearTimer()
    this.triggerRefresh(true)
  }

  private triggerRefresh(queueIfBusy: boolean): void {
    if (this.expired) {
      return
    }
    if (this.inFlight) {
      if (queueIfBusy) {
        this.pendingRefresh = true
      }
      return
    }
    void this.refresh()
  }

  private async refresh(): Promise<void> {
    this.inFlight = true
    const window = this.requestedWindow
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs)
    if (this.snapshot.overview === null && this.snapshot.status === 'error') {
      this.update({ status: 'loading', error: null, stale: false })
    }
    try {
      const overview = await this.fetchOverview(window, controller.signal)
      if (window === this.requestedWindow) {
        this.update({
          status: 'ready',
          overview,
          stale: false,
          error: null,
        })
      }
    } catch (error) {
      if (isUnauthorized(error)) {
        this.expired = true
        this.clearTimer()
        this.onUnauthorized()
        return
      }
      if (window === this.requestedWindow) {
        const message = monitoringErrorMessage(error)
        const overview = this.snapshot.overview
        if (overview === null) {
          this.update({ status: 'error', stale: false, error: message })
        } else if (overview.window !== window) {
          this.requestedWindow = overview.window
          this.update({
            window: overview.window,
            stale: true,
            error: message,
          })
        } else {
          this.update({ stale: true, error: message })
        }
      }
    } finally {
      clearTimeout(timeout)
      this.inFlight = false
      if (
        !this.expired &&
        !this.snapshot.paused &&
        (this.requestedWindow !== window || this.pendingRefresh)
      ) {
        this.pendingRefresh = false
        void this.refresh()
      } else {
        this.pendingRefresh = false
        this.scheduleNext()
      }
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
