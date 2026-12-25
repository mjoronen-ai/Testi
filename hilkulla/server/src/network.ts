/** Which address phones on the same network should use. Machines often have many. */
import os from "node:os";

export interface LanAddress {
  address: string;
  label: string;
}

const VIRTUAL = /vethernet|wsl|docker|^br-|^veth|virbr|vmnet|vmware|virtualbox|vbox|hyper-?v|tailscale|zerotier|^zt|^tun|^tap|^utun|^ppp|^wg|vpn|loopback|awdl|llw/i;
const PHYSICAL = /^(en|eth|wlan|wlp|enp|eno|wi-?fi|ethernet|lähiverkko|langaton)/i;

/** Lower is better. */
export function rankAddress(name: string, address: string): number {
  let rank = 0;
  if (VIRTUAL.test(name)) rank += 100;
  else if (!PHYSICAL.test(name)) rank += 10;
  if (address.startsWith("192.168.")) rank += 0;
  else if (address.startsWith("10.")) rank += 1;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) rank += 2;
  else if (address.startsWith("169.254.")) rank += 200;
  else rank += 5;
  // VirtualBox's host-only network looks like a home router's.
  if (address.startsWith("192.168.56.")) rank += 50;
  return rank;
}

export function lanAddresses(interfaces = os.networkInterfaces()): LanAddress[] {
  return Object.entries(interfaces)
    .flatMap(([name, list]) =>
      (list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ name, address: i.address })),
    )
    .sort((a, b) => rankAddress(a.name, a.address) - rankAddress(b.name, b.address))
    .map(({ name, address }) => ({ address, label: name }));
}
