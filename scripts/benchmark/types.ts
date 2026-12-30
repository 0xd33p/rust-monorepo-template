export type BenchmarkSection = 'inner-loop' | 'onboarding'

export interface BenchmarkFlags {
  sections: BenchmarkSection[]
  help: boolean
}

export interface StageTiming {
  name: string
  ms: number
}

export interface InnerLoopResult {
  warmupMs: number | null
  totalMs: number
  steps: StageTiming[]
  frontendUnitTestsMs: number
}

export interface OnboardingPorts {
  backend: number
  frontend: number
  postgres: number
  mailpitSmtp: number
  mailpitHttp: number
}

export interface OnboardingResult {
  setupMs: number
  migrateMs: number
  devReadyMs: number
  totalMs: number
  ports: OnboardingPorts
  conditions: string[]
}

export interface MachineMetadata {
  recordedAt: string
  platform: string
  kernel: string
  arch: string
  cpuModel: string
  cpuCores: number
  memoryGiB: number
  bunVersion: string
  rustVersion: string
  dockerVersion: string
}

export interface BenchmarkResult {
  metadata: MachineMetadata
  innerLoop: InnerLoopResult | null
  onboarding: OnboardingResult | null
}

export interface OnboardingWorkspace {
  root: string
  projectName: string
  ports: OnboardingPorts
  env: NodeJS.ProcessEnv
  healthUrl: string
  frontendUrl: string
  cleanup: () => Promise<void>
}

export interface DevSession {
  stop: () => Promise<void>
}
