export interface Ipv4Cidr {
  network: number
  prefix: number
}

export function ipv4ToInt(value: string): number | null {
  const parts = value.split('.')
  if (parts.length !== 4) {
    return null
  }
  let result = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null
    }
    const octet = Number(part)
    if (octet > 255) {
      return null
    }
    result = ((result << 8) | octet) >>> 0
  }
  return result
}

function prefixMask(prefix: number): number {
  if (prefix === 0) {
    return 0
  }
  return (0xffffffff << (32 - prefix)) >>> 0
}

export function parseIpv4Cidr(value: string): Ipv4Cidr | null {
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.includes(':')) {
    return null
  }
  const [address, rawPrefix, extra] = trimmed.split('/')
  if (extra !== undefined) {
    return null
  }
  const ip = ipv4ToInt(address)
  if (ip === null) {
    return null
  }
  if (rawPrefix !== undefined && !/^\d{1,2}$/.test(rawPrefix)) {
    return null
  }
  const prefix = rawPrefix === undefined ? 32 : Number(rawPrefix)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    return null
  }
  return { network: (ip & prefixMask(prefix)) >>> 0, prefix }
}

export function cidrsOverlap(left: string, right: string): boolean {
  const a = parseIpv4Cidr(left)
  const b = parseIpv4Cidr(right)
  if (!a || !b) {
    return false
  }
  const mask = prefixMask(Math.min(a.prefix, b.prefix))
  return ((a.network & mask) >>> 0) === ((b.network & mask) >>> 0)
}

export function parseSubnetList(output: string): string[] {
  return output
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
}

function formatIpv4(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join('.')
}

function candidateSubnets(): string[] {
  const pools: Ipv4Cidr[] = [
    { network: ipv4ToInt('172.31.0.0') ?? 0, prefix: 16 },
    { network: ipv4ToInt('10.240.0.0') ?? 0, prefix: 16 },
    { network: ipv4ToInt('192.168.240.0') ?? 0, prefix: 20 },
  ]
  const candidates: string[] = []
  for (const pool of pools) {
    const size = 2 ** (32 - pool.prefix)
    for (let index = 0; index < size / 256; index += 1) {
      const network = (pool.network + index * 256) >>> 0
      candidates.push(`${formatIpv4(network)}/24`)
    }
  }
  return candidates
}

export function selectFreeSubnets(
  existing: string[],
  count: number,
  reserved: string[] = [],
): string[] {
  const taken = [...existing, ...reserved]
  const selected: string[] = []
  for (const candidate of candidateSubnets()) {
    if (selected.length >= count) {
      break
    }
    if (taken.some((cidr) => cidrsOverlap(candidate, cidr))) {
      continue
    }
    selected.push(candidate)
    taken.push(candidate)
  }
  if (selected.length < count) {
    throw new Error(
      `Could not find ${count} free private /24 subnets for the production smoke.`,
    )
  }
  return selected
}
