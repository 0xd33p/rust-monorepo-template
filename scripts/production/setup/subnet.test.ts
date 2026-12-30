import { expect, test } from 'bun:test'
import {
  cidrsOverlap,
  parseIpv4Cidr,
  parseSubnetList,
  selectFreeSubnets,
} from './subnet'

test('parseIpv4Cidr validates IPv4 CIDRs and bare addresses', () => {
  expect(parseIpv4Cidr('172.31.240.0/24')).toEqual({
    network: 0xac1ff000,
    prefix: 24,
  })
  expect(parseIpv4Cidr('10.0.0.5')).toEqual({
    network: 0x0a000005,
    prefix: 32,
  })
  expect(parseIpv4Cidr('172.31.240.0/33')).toBeNull()
  expect(parseIpv4Cidr('172.31.240.0/abc')).toBeNull()
  expect(parseIpv4Cidr('10.0.0.0/')).toBeNull()
  expect(parseIpv4Cidr('300.1.1.1/24')).toBeNull()
  expect(parseIpv4Cidr('2001:db8::/32')).toBeNull()
  expect(parseIpv4Cidr('')).toBeNull()
})

test('cidrsOverlap detects identical, nested, and disjoint IPv4 ranges', () => {
  expect(cidrsOverlap('172.17.0.0/16', '172.17.5.0/24')).toBe(true)
  expect(cidrsOverlap('172.31.0.0/24', '172.31.1.0/24')).toBe(false)
  expect(cidrsOverlap('172.31.0.0/24', '2001:db8::/32')).toBe(false)
  expect(cidrsOverlap('10.0.0.0/8', '10.250.0.0/16')).toBe(true)
})

test('parseSubnetList extracts tokens from docker network inspect output', () => {
  expect(
    parseSubnetList(' 172.17.0.0/16 172.18.0.0/16\n172.19.0.0/16 \n'),
  ).toEqual(['172.17.0.0/16', '172.18.0.0/16', '172.19.0.0/16'])
  expect(parseSubnetList('   \n')).toEqual([])
})

test('selectFreeSubnets avoids existing networks, reserved ranges, and earlier picks', () => {
  expect(
    selectFreeSubnets(
      [
        '172.17.0.0/16',
        '172.31.0.0/24',
        '172.31.1.0/24',
      ],
      2,
    ),
  ).toEqual(['172.31.2.0/24', '172.31.3.0/24'])
  expect(
    selectFreeSubnets(['172.31.0.0/24'], 2, ['172.31.1.0/24']),
  ).toEqual(['172.31.2.0/24', '172.31.3.0/24'])
})

test('selectFreeSubnets falls back to other private pools when the first pool is taken', () => {
  expect(selectFreeSubnets(['172.31.0.0/16'], 2)).toEqual([
    '10.240.0.0/24',
    '10.240.1.0/24',
  ])
  expect(
    selectFreeSubnets(['172.31.0.0/16', '10.240.0.0/16'], 1),
  ).toEqual(['192.168.240.0/24'])
})

test('selectFreeSubnets returns no subnets for a zero count', () => {
  expect(selectFreeSubnets([], 0)).toEqual([])
})
