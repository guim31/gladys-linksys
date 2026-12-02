// -----------------------------------------------------------------------------
// An in-memory Linksys router answering JNAP like the published formats
// (test/fixtures/linksys/): POST /JNAP/ with X-JNAP-Action, the admin
// password in X-JNAP-Authorization, { result, output } answers. Used by the
// tests through createNetwork(), and by scripts/fake-router.mjs, which serves
// it over HTTP for the Docker test.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

const JNAP = 'http://linksys.com/jnap';
const PUBLIC_ACTIONS = new Set([`${JNAP}/core/GetDeviceInfo`]);

const loadFixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/linksys/${name}.json`, import.meta.url), 'utf8'));

const sameMac = (a, b) =>
  typeof a === 'string' &&
  a.replace(/-/g, ':').toLowerCase() === b.replace(/-/g, ':').toLowerCase();

export class FakeLinksys {
  /**
   * @param {object} [options]
   * @param {string} [options.fixture] file of test/fixtures/linksys/
   * @param {string} [options.password]
   */
  constructor({ fixture = 'ea7500', password = 'secret-Linksys-pw' } = {}) {
    this.data = loadFixture(fixture);
    this.password = password;
    this.offline = false;
    this.rebooted = 0;
    this.requests = [];
    this.notLinksys = false;
  }

  /** Answer one HTTP request: { status, headers, body }. */
  handle(url, { method = 'POST', headers = {}, json } = {}) {
    const path = new URL(url).pathname;
    const action = headers['X-JNAP-Action'];
    this.requests.push({ path, action, auth: headers['X-JNAP-Authorization'] ?? null });
    const reply = (status, body) => ({
      status,
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    if (this.notLinksys) {
      return reply(404, '<html>Not found</html>');
    }
    if (path !== '/JNAP/' || method !== 'POST' || !action || json === undefined) {
      return reply(404, '<html>Not found</html>');
    }
    if (!PUBLIC_ACTIONS.has(action)) {
      const expected = `Basic ${Buffer.from(`admin:${this.password}`).toString('base64')}`;
      if (headers['X-JNAP-Authorization'] !== expected) {
        return reply(200, { result: '_ErrorUnauthorized' });
      }
    }
    switch (action) {
      case `${JNAP}/core/GetDeviceInfo`:
        return reply(200, { result: 'OK', output: this.data.deviceInfo });
      case `${JNAP}/router/GetWANStatus`:
        return reply(200, { result: 'OK', output: this.data.wan });
      case `${JNAP}/devicelist/GetDevices`:
        return reply(200, { result: 'OK', output: this.data.devices });
      case `${JNAP}/networkconnections/GetNetworkConnections`:
        if (!this.data.connections) {
          return reply(200, {
            result: '_ErrorUnknownAction',
            error: `Unknown action '${action}'`,
          });
        }
        return reply(200, { result: 'OK', output: this.data.connections });
      case `${JNAP}/core/Reboot`:
        this.rebooted += 1;
        return reply(200, { result: 'OK', output: {} });
      default:
        return reply(200, { result: '_ErrorUnknownAction', error: `Unknown action '${action}'` });
    }
  }

  device(mac) {
    return this.data.devices.devices.find((device) =>
      (device.knownInterfaces ?? []).some((iface) => sameMac(iface.macAddress, mac)),
    );
  }

  /** A device connects (a new one is added to the device list). */
  connect(mac, { ip = '192.0.2.99', band = '5GHz', name = null, wired = false } = {}) {
    let device = this.device(mac);
    if (!device) {
      device = {
        deviceID: `new-${mac}`,
        isAuthority: false,
        friendlyName: name,
        knownInterfaces: [
          wired
            ? { macAddress: mac.toUpperCase(), interfaceType: 'Wired' }
            : { macAddress: mac.toUpperCase(), interfaceType: 'Wireless', band },
        ],
        connections: [],
        properties: [],
      };
      this.data.devices.devices.push(device);
    }
    device.connections = [{ macAddress: mac.toUpperCase(), ipAddress: ip }];
    if (this.data.connections) {
      this.data.connections.connections = this.data.connections.connections.filter(
        (item) => !sameMac(item.macAddress, mac),
      );
      this.data.connections.connections.push(
        wired
          ? { macAddress: mac.toUpperCase(), negotiatedMbps: 1000 }
          : { macAddress: mac.toUpperCase(), wireless: { band, signalDecibels: -60 } },
      );
    }
    return device;
  }

  /** A device leaves: no connection any more, still in the device list. */
  disconnect(mac) {
    const device = this.device(mac);
    if (device) {
      device.connections = (device.connections ?? []).filter(
        (item) => !sameMac(item.macAddress, mac),
      );
    }
    if (this.data.connections) {
      this.data.connections.connections = this.data.connections.connections.filter(
        (item) => !sameMac(item.macAddress, mac),
      );
    }
  }

  setWan(connected, ip = null) {
    this.data.wan.wanStatus = connected ? 'Connected' : 'Disconnected';
    if (connected) {
      this.data.wan.wanConnection = { ...this.data.wan.wanConnection, ipAddress: ip };
    } else {
      delete this.data.wan.wanConnection;
    }
  }

  goOffline() {
    this.offline = true;
  }

  goOnline() {
    this.offline = false;
  }
}

/**
 * A fake network: the request function of the client (src/linksys/http.js
 * signature), routed by host to the fake routers.
 */
export function createNetwork(routers) {
  return {
    async request(url, options = {}) {
      const { hostname } = new URL(url);
      const router = routers[hostname];
      if (!router || router.offline) {
        const error = new Error(`connect ECONNREFUSED ${hostname}`);
        error.code = 'ECONNREFUSED';
        throw error;
      }
      return router.handle(url, options);
    },
  };
}
