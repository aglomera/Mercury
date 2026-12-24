import os from 'node:os';
import type { NetworkInterfaceInfo, PairingInfo, ServerConfig } from '../shared/protocol';

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return 0;
  }
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function intToIpv4(num: number): string {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255,
  ].join('.');
}

export function calculateBroadcast(ip: string, netmask: string): string {
  const ipInt = ipv4ToInt(ip);
  const maskInt = ipv4ToInt(netmask);
  if (ipInt === 0 || maskInt === 0) {
    return '255.255.255.255';
  }
  const broadcast = (ipInt | (~maskInt >>> 0)) >>> 0;
  return intToIpv4(broadcast);
}

export function listNetworkInterfaces(): NetworkInterfaceInfo[] {
  const map = os.networkInterfaces();
  const result: NetworkInterfaceInfo[] = [];

  for (const [name, list] of Object.entries(map)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.internal || addr.family !== 'IPv4') continue;
      if (!addr.address || !addr.netmask) continue;
      result.push({
        name,
        ip: addr.address,
        netmask: addr.netmask,
        mac: addr.mac && addr.mac !== '00:00:00:00:00:00' ? addr.mac.toUpperCase() : '',
        broadcast: calculateBroadcast(addr.address, addr.netmask),
      });
    }
  }

  // Prefer physical Ethernet/Wi-Fi interfaces over virtual bridges (docker/veth/virbr)
  result.sort((a, b) => scoreInterface(b.name) - scoreInterface(a.name));
  return result;
}

function scoreInterface(name: string): number {
  const lower = name.toLowerCase();
  if (lower.startsWith('en') || lower.startsWith('eth')) return 100;
  if (lower.startsWith('wl')) return 80;
  if (lower.startsWith('tailscale')) return 50;
  if (lower.startsWith('docker') || lower.startsWith('veth') || lower.startsWith('br-')) return 10;
  return 30;
}

export function buildPairingInfo(config: ServerConfig): PairingInfo {
  const interfaces = listNetworkInterfaces();
  const primary = interfaces[0];
  return {
    deviceName: config.deviceName,
    host: primary?.ip ?? '127.0.0.1',
    port: config.port,
    token: config.pairingToken,
    wolPort: config.wolPort,
    mac: primary?.mac ?? '',
    broadcast: primary?.broadcast ?? '255.255.255.255',
    interfaces,
  };
}
