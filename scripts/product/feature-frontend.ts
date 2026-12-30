import {
  insertArrayEntry,
  insertImportLine,
  insertObjectEntry,
} from './source-edit'
import {
  productIdentifiers,
  singleQuoted,
  type ProductSpec,
} from './spec'

export function registerFrontendFeature(
  indexSource: string,
  spec: ProductSpec,
): string {
  const identifiers = productIdentifiers(spec)
  let result = insertImportLine(
    indexSource,
    `import ${identifiers.pageComponent} from './${identifiers.pageComponent}'`,
  )
  result = insertObjectEntry(
    result,
    'permissionLabels: {',
    `${singleQuoted(spec.permissionCode)}: ${singleQuoted(spec.permissionLabel)}`,
  )
  return insertArrayEntry(
    result,
    'routes: [',
    `{ path: ${singleQuoted(spec.routePath)}, label: ${singleQuoted(spec.routeLabel)}, component: ${identifiers.pageComponent} }`,
  )
}

export function registerAcceptanceConfig(
  configSource: string,
  spec: ProductSpec,
): string {
  let result = insertObjectEntry(
    configSource,
    'routeLabels: {',
    `${singleQuoted(spec.routePath)}: ${singleQuoted(spec.routeLabel)}`,
  )
  result = insertArrayEntry(
    result,
    'permissionCodes: [',
    singleQuoted(spec.permissionCode),
  )
  return insertObjectEntry(
    result,
    'permissionLabels: {',
    `${singleQuoted(spec.permissionCode)}: ${singleQuoted(spec.permissionLabel)}`,
  )
}
