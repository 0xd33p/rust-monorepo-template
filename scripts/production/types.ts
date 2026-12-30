export type ProductionMode = 'standalone' | 'external'

export interface ProductionFlags {
  help: boolean
}

export interface ProductionPorts {
  http: number
  https: number
}

export interface ProductionImages {
  backend: string
  web: string
}

export interface HttpResponse {
  status: number
  headers: Record<string, string>
  body: string
}

export type StackService = 'postgres' | 'migrate' | 'backend' | 'web'

export interface StackTarget {
  projectName: string
  mode: ProductionMode
  envFile: string
}

export interface ModeResources {
  stacks: StackTarget[]
  helperContainers: string[]
  networks: string[]
}

export interface RunningStack {
  ids: Record<StackService, string>
  summary: string
}

export type RegisterCleanup = (
  cleanup: () => Promise<void> | void,
) => () => void
