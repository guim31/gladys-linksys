// -----------------------------------------------------------------------------
// Readers of the JNAP answers. Each one accepts a partial or odd answer (an
// older firmware, a Velop node) and returns plain values, null when unknown.
//
// GetDevices lists every device the router has ever seen (its device
// database), the router itself and the Velop nodes included. A device has
// `knownInterfaces` (its MAC addresses, `interfaceType` Wired / Wireless /
// Unknown, `band` for Wi-Fi) and `connections` (one per interface connected
// right now: `macAddress`, `ipAddress`, `isGuest` on some firmware; older
// firmware has `knownMACAddresses` instead of `knownInterfaces`). The
// connections empty = offline. The name the user gave in the Linksys app is
// the `userDeviceName` property; `friendlyName` is the one the router found.
//
// GetNetworkConnections (not on every firmware) lists the connected
// interfaces with their live link: `wireless` { band, signalDecibels,
// isGuest } for Wi-Fi, no `wireless` for a cable.
// -----------------------------------------------------------------------------

const MAC = /^[0-9a-f]{2}([:-]?)[0-9a-f]{2}(\1[0-9a-f]{2}){4}$/i;

/** "AA-BB-CC-DD-EE-FF" or "aabbccddeeff" → "aa:bb:cc:dd:ee:ff"; null when not a MAC. */
export function normalizeMac(value) {
  if (typeof value !== 'string' || !MAC.test(value.trim())) {
    return null;
  }
  const hex = value.trim().replace(/[:-]/g, '').toLowerCase();
  if (hex === '000000000000') {
    return null;
  }
  return hex.match(/../g).join(':');
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** GetDeviceInfo → { model, manufacturer, description, firmware, serial, hardware } */
export function parseDeviceInfo(output = {}) {
  return {
    model: text(output.modelNumber),
    manufacturer: text(output.manufacturer),
    description: text(output.description),
    firmware: text(output.firmwareVersion),
    serial: text(output.serialNumber),
    hardware: text(output.hardwareVersion),
  };
}

/**
 * GetWANStatus → { status, connected, ip, type }
 * `wanStatus` is "Connected", "Connecting" or "Disconnected"; the WAN
 * address is the one of the router's Internet port (behind an ISP box, a
 * private address).
 */
export function parseWan(output = {}) {
  const status = text(output.wanStatus);
  const connection = output.wanConnection && typeof output.wanConnection === 'object';
  return {
    status,
    connected: status === null ? null : status === 'Connected',
    ip: connection ? text(output.wanConnection.ipAddress) : null,
    type: (connection ? text(output.wanConnection.wanType) : null) ?? text(output.detectedWANType),
  };
}

/** "5GHz" → "5 GHz"; null for anything else. */
export function bandLabel(value) {
  const match = typeof value === 'string' ? value.match(/^\s*(2\.4|5|6)\s*GHz\s*$/i) : null;
  return match ? `${match[1]} GHz` : null;
}

const isNode = (device) =>
  device.isAuthority === true || (typeof device.nodeType === 'string' && device.nodeType !== '');

/** The name of a device: the one given in the Linksys app, else the one the router found. */
export function deviceName(device) {
  const property = (device.properties ?? []).find(
    (item) => item?.name === 'userDeviceName' && text(item.value),
  );
  return text(property?.value) ?? text(device.friendlyName) ?? null;
}

/**
 * The network devices of a reading, one entry per MAC address (a laptop with
 * Wi-Fi and a cable is two entries: each one is present on its own).
 * The router and the Velop nodes are left out.
 * @param {object} devicesOutput GetDevices output
 * @param {object|null} connectionsOutput GetNetworkConnections output, if read
 * @returns {Array<{ mac, name, ip, band, wired, online, guest, interfaces }>}
 */
export function parseClients(devicesOutput = {}, connectionsOutput = null) {
  const live = new Map();
  for (const item of connectionsOutput?.connections ?? []) {
    const mac = normalizeMac(item?.macAddress);
    if (mac) {
      live.set(mac, item);
    }
  }
  const clients = new Map();
  for (const device of devicesOutput.devices ?? []) {
    if (!device || typeof device !== 'object' || isNode(device)) {
      continue;
    }
    const connections = new Map();
    for (const item of device.connections ?? []) {
      const mac = normalizeMac(item?.macAddress);
      if (mac) {
        connections.set(mac, item);
      }
    }
    // Older firmware lists the plain `knownMACAddresses` instead.
    const declared = Array.isArray(device.knownInterfaces)
      ? device.knownInterfaces
      : (device.knownMACAddresses ?? []).map((macAddress) => ({ macAddress }));
    const interfaces = declared
      .map((item) => ({ ...item, mac: normalizeMac(item?.macAddress) }))
      .filter((item) => item.mac);
    for (const iface of interfaces) {
      const connection = connections.get(iface.mac) ?? null;
      const link = live.get(iface.mac) ?? null;
      const kind =
        iface.interfaceType === 'Wired' ? true : iface.interfaceType === 'Wireless' ? false : null;
      const wired = link ? !link.wireless : kind;
      const band = wired
        ? null
        : (bandLabel(link?.wireless?.band) ?? (wired === false ? bandLabel(iface.band) : null));
      const entry = {
        mac: iface.mac,
        name: deviceName(device),
        ip: text(connection?.ipAddress),
        band,
        wired,
        online: Boolean(connection || link),
        guest: connection?.isGuest === true || link?.wireless?.isGuest === true,
        interfaces: interfaces.length,
      };
      // The device database may keep a stale entry next to the current one for
      // the same MAC: the connected one wins, else the first one.
      const previous = clients.get(iface.mac);
      if (!previous || (!previous.online && entry.online)) {
        clients.set(iface.mac, entry);
      }
    }
  }
  return [...clients.values()];
}
