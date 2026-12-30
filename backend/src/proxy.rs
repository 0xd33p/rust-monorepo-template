use std::{fmt, net::IpAddr, str::FromStr};

use axum::http::HeaderMap;

const FORWARDED_FOR: &str = "x-forwarded-for";

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TrustedProxies {
    networks: Vec<IpNetwork>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IpNetwork {
    address: IpAddr,
    prefix: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InvalidProxyEntry;

impl fmt::Display for InvalidProxyEntry {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("invalid trusted proxy entry")
    }
}

impl std::error::Error for InvalidProxyEntry {}

impl FromStr for TrustedProxies {
    type Err = InvalidProxyEntry;

    fn from_str(raw: &str) -> Result<Self, Self::Err> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Ok(Self::default());
        }
        let networks = trimmed
            .split(',')
            .map(|entry| entry.trim().parse())
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self { networks })
    }
}

impl FromStr for IpNetwork {
    type Err = InvalidProxyEntry;

    fn from_str(raw: &str) -> Result<Self, Self::Err> {
        let (address, prefix) = match raw.split_once('/') {
            Some((address, prefix)) => {
                let address = parse_ip(address)?;
                let prefix: u8 = prefix.parse().map_err(|_| InvalidProxyEntry)?;
                (address, prefix)
            }
            None => {
                let address = parse_ip(raw)?;
                (address, max_prefix(address))
            }
        };
        if prefix > max_prefix(address) {
            return Err(InvalidProxyEntry);
        }
        Ok(Self { address, prefix })
    }
}

impl IpNetwork {
    fn contains(&self, ip: IpAddr) -> bool {
        match (self.address, normalize(ip)) {
            (IpAddr::V4(network), IpAddr::V4(ip)) => {
                let mask = prefix_mask_v4(self.prefix);
                (u32::from(network) & mask) == (u32::from(ip) & mask)
            }
            (IpAddr::V6(network), IpAddr::V6(ip)) => {
                let mask = prefix_mask_v6(self.prefix);
                (u128::from(network) & mask) == (u128::from(ip) & mask)
            }
            _ => false,
        }
    }
}

impl TrustedProxies {
    pub fn is_empty(&self) -> bool {
        self.networks.is_empty()
    }

    pub fn contains(&self, ip: IpAddr) -> bool {
        self.networks.iter().any(|network| network.contains(ip))
    }
}

pub fn client_ip(peer: IpAddr, headers: &HeaderMap, trusted: &TrustedProxies) -> IpAddr {
    let peer = normalize(peer);
    if trusted.is_empty() || !trusted.contains(peer) {
        return peer;
    }
    let Some(entries) = forwarded_for(headers) else {
        return peer;
    };
    entries
        .iter()
        .rev()
        .find(|candidate| !trusted.contains(**candidate))
        .copied()
        .unwrap_or(entries[0])
}

fn forwarded_for(headers: &HeaderMap) -> Option<Vec<IpAddr>> {
    let mut entries = Vec::new();
    for value in headers.get_all(FORWARDED_FOR) {
        let text = value.to_str().ok()?;
        for token in text.split(',') {
            let token = token.trim();
            if token.is_empty() {
                return None;
            }
            entries.push(parse_ip(token).ok()?);
        }
    }
    if entries.is_empty() {
        None
    } else {
        Some(entries)
    }
}

fn parse_ip(raw: &str) -> Result<IpAddr, InvalidProxyEntry> {
    raw.parse::<IpAddr>()
        .map(normalize)
        .map_err(|_| InvalidProxyEntry)
}

fn normalize(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(address) => match address.to_ipv4_mapped() {
            Some(address) => IpAddr::V4(address),
            None => IpAddr::V6(address),
        },
        IpAddr::V4(_) => ip,
    }
}

fn max_prefix(address: IpAddr) -> u8 {
    match address {
        IpAddr::V4(_) => 32,
        IpAddr::V6(_) => 128,
    }
}

fn prefix_mask_v4(prefix: u8) -> u32 {
    if prefix == 0 {
        0
    } else {
        u32::MAX << (32 - prefix)
    }
}

fn prefix_mask_v6(prefix: u8) -> u128 {
    if prefix == 0 {
        0
    } else {
        u128::MAX << (128 - prefix)
    }
}
