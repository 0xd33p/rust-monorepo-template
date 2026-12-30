import type { ReactNode } from 'react'

export interface LayoutBrand {
  readonly name: string
  readonly logo: string
  readonly homePath: string
}

export interface LayoutNavItem {
  readonly label: string
  readonly path: string
  readonly icon?: ReactNode
}

export interface LayoutNavSection {
  readonly label: string
  readonly items: readonly LayoutNavItem[]
}
