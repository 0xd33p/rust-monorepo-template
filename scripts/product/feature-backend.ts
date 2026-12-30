import { productPermissionGuardSource } from './backend'
import {
  appendMatchArm,
  findClosingBrace,
  insertEnumVariant,
  lineIndentAt,
  replaceAllArray,
} from './rust-edit'
import {
  doubleQuoted,
  productIdentifiers,
  type ProductSpec,
} from './spec'

export function registerBackendModule(
  modSource: string,
  spec: ProductSpec,
): string {
  const identifiers = productIdentifiers(spec)
  if (new RegExp(`\\bmod ${spec.slug};`).test(modSource)) {
    throw new Error(`Module ${spec.slug} is already registered`)
  }
  if (modSource.includes(`.merge(${spec.slug}::routes())`)) {
    throw new Error(`Routes for ${spec.slug} are already registered`)
  }
  const lines = modSource.split('\n')
  const modLineIndexes: number[] = []
  for (let index = 0; index < lines.length; index += 1) {
    if (/^mod [a-z0-9_]+;$/.test(lines[index].trim())) {
      modLineIndexes.push(index)
    }
  }
  let insertAt = modLineIndexes.length > 0 ? modLineIndexes.at(-1)! + 1 : 0
  for (const index of modLineIndexes) {
    const existing = lines[index].trim().slice(4, -1)
    if (existing > spec.slug) {
      insertAt = index
      break
    }
  }
  lines.splice(insertAt, 0, `mod ${spec.slug};`)
  let result = lines.join('\n')

  const exportMarker = 'pub use permission::{'
  const exportIndex = result.indexOf(exportMarker)
  if (exportIndex === -1) {
    throw new Error('Source is missing the permission re-export')
  }
  const openBrace = result.indexOf('{', exportIndex)
  const closeBrace = findClosingBrace(result, openBrace)
  const semicolon = result.indexOf(';', closeBrace)
  const names = result
    .slice(openBrace + 1, closeBrace)
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  if (names.includes(identifiers.permissionType)) {
    throw new Error(`Permission type ${identifiers.permissionType} is already exported`)
  }
  names.push(identifiers.permissionType)
  names.sort()
  const exportStart = result.lastIndexOf('\n', exportIndex - 1) + 1
  const exportIndent = lineIndentAt(result, exportIndex)
  const oneLine = `${exportIndent}pub use permission::{${names.join(', ')}};`
  const groupedLine = `${exportIndent}    ${names.join(', ')},`
  const replacement =
    oneLine.length <= 100
      ? oneLine
      : groupedLine.length <= 100
        ? `${exportIndent}pub use permission::{\n${groupedLine}\n${exportIndent}};`
        : `${exportIndent}pub use permission::{\n${names
            .map((name) => `${exportIndent}    ${name},`)
            .join('\n')}\n${exportIndent}};`
  result = `${result.slice(0, exportStart)}${replacement}${result.slice(semicolon + 1)}`

  const routesMarker = 'pub fn routes() -> Router<AppState> {'
  const routesIndex = result.indexOf(routesMarker)
  if (routesIndex === -1) {
    throw new Error('Source is missing the product routes function')
  }
  const routesOpen = result.indexOf('{', routesIndex)
  const routesClose = findClosingBrace(result, routesOpen)
  const body = result.slice(routesOpen + 1, routesClose)
  const chainPattern =
    /Router::new\(\)(?:\s*\.merge\([a-z0-9_]+::routes\(\)\))*/
  const chain = body.match(chainPattern)
  if (!chain || chain.index === undefined) {
    throw new Error('Source is missing the product Router chain')
  }
  const modules = [
    ...chain[0].matchAll(/\.merge\(([a-z0-9_]+)::routes\(\)\)/g),
  ].map((match) => match[1])
  modules.push(spec.slug)
  const lineIndent = lineIndentAt(body, chain.index)
  const mergeChain = modules
    .map((module) => `.merge(${module}::routes())`)
    .join('')
  const inlineChain = `Router::new()${mergeChain}`
  const chainSource =
    lineIndent.length + inlineChain.length <= 60
      ? inlineChain
      : `Router::new()\n${modules
          .map((module) => `${lineIndent}    .merge(${module}::routes())`)
          .join('\n')}`
  const newBody = `${body.slice(0, chain.index)}${chainSource}${body.slice(chain.index + chain[0].length)}`
  return `${result.slice(0, routesOpen + 1)}${newBody}${result.slice(routesClose)}`
}

export function registerBackendPermission(
  permissionSource: string,
  spec: ProductSpec,
): string {
  const identifiers = productIdentifiers(spec)
  if (new RegExp(`\\b${identifiers.permissionType}\\b`).test(permissionSource)) {
    throw new Error(
      `Permission type ${identifiers.permissionType} is already registered`,
    )
  }
  let result = insertEnumVariant(
    permissionSource,
    'ProductPermission',
    identifiers.permissionType,
  )
  result = replaceAllArray(result, identifiers.permissionType)
  result = appendMatchArm(
    result,
    'code',
    `Self::${identifiers.permissionType} => ${doubleQuoted(spec.permissionCode)}`,
  )
  const base = result.endsWith('\n') ? result : `${result}\n`
  return `${base}\n${productPermissionGuardSource(spec)}`
}

export function registerBackendDatabaseOperation(
  operationSource: string,
  spec: ProductSpec,
): string {
  const identifiers = productIdentifiers(spec)
  if (new RegExp(`\\b${identifiers.operationVariant}\\b`).test(operationSource)) {
    throw new Error(
      `Database operation ${identifiers.operationVariant} is already registered`,
    )
  }
  let result = insertEnumVariant(
    operationSource,
    'ProductDatabaseOperation',
    identifiers.operationVariant,
  )
  result = replaceAllArray(result, identifiers.operationVariant)
  return appendMatchArm(
    result,
    'as_str',
    `Self::${identifiers.operationVariant} => ${doubleQuoted(identifiers.operationName)}`,
  )
}

export function registerBackendTestMain(
  mainSource: string,
  spec: ProductSpec,
): string {
  const moduleName = `feature_${spec.slug}`
  if (new RegExp(`\\bmod ${moduleName};`).test(mainSource)) {
    throw new Error(`Test module ${moduleName} is already registered`)
  }
  const lines = mainSource.split('\n')
  const modLineIndexes: number[] = []
  for (let index = 0; index < lines.length; index += 1) {
    if (/^mod [a-z0-9_]+;$/.test(lines[index].trim())) {
      modLineIndexes.push(index)
    }
  }
  let insertAt =
    modLineIndexes.length > 0 ? modLineIndexes.at(-1)! + 1 : lines.length
  for (const index of modLineIndexes) {
    const existing = lines[index].trim().slice(4, -1)
    if (existing > moduleName) {
      insertAt = index
      break
    }
  }
  lines.splice(insertAt, 0, `mod ${moduleName};`)
  return lines.join('\n')
}
