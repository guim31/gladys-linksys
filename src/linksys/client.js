// -----------------------------------------------------------------------------
// JNAP client: the local API of the Linksys Smart Wi-Fi routers and Velop
// mesh systems, the one their web interface and app use.
//
//   POST /JNAP/   X-JNAP-Action: http://linksys.com/jnap/<service>/<Action>
//                 X-JNAP-Authorization: Basic base64("admin:" + password)
//   body: the JSON input of the action ({} for the readings)
//   answer: 200 { "result": "OK", "output": { ... } }, or a result such as
//           "_ErrorUnauthorized", "_ErrorUnknownAction", "ErrorInvalidAdminPassword"
//
// The user name is always `admin`: the router has a single admin password.
// One request per action (not core/Transaction: recent firmware refuses a
// transaction mixing actions with and without authentication, and an unknown
// action fails the whole transaction).
// -----------------------------------------------------------------------------

import { ERROR_KINDS, LinksysError } from './errors.js';
import { httpRequest } from './http.js';

const JNAP = 'http://linksys.com/jnap';

export const JNAP_ACTIONS = Object.freeze({
  DEVICE_INFO: `${JNAP}/core/GetDeviceInfo`,
  DEVICES: `${JNAP}/devicelist/GetDevices`,
  WAN: `${JNAP}/router/GetWANStatus`,
  CONNECTIONS: `${JNAP}/networkconnections/GetNetworkConnections`,
  REBOOT: `${JNAP}/core/Reboot`,
});

const AUTH_RESULTS = new Set([
  '_ErrorUnauthorized',
  'ErrorInvalidAdminPassword',
  'ErrorPasswordCheckDelayed',
]);

/** "http://192.0.2.1/JNAP/", with brackets around an IPv6 address. */
export function jnapUrl({ protocol = 'http:', host, port = null }) {
  const name = host.includes(':') ? `[${host}]` : host;
  return `${protocol}//${name}${port ? `:${port}` : ''}/JNAP/`;
}

export class JnapClient {
  /**
   * @param {object} options
   * @param {string} [options.protocol] 'http:' or 'https:'
   * @param {string} options.host
   * @param {number|null} [options.port]
   * @param {string} options.password admin password
   * @param {Function} [options.request] httpRequest (test seam)
   * @param {number} [options.timeoutMs]
   */
  constructor({ protocol, host, port, password, request = httpRequest, timeoutMs = 10_000 }) {
    this.url = jnapUrl({ protocol, host, port });
    // Kept as the header value only: never logged, never put in a message.
    this.authorization = `Basic ${Buffer.from(`admin:${password}`, 'utf8').toString('base64')}`;
    this.request = request;
    this.timeoutMs = timeoutMs;
  }

  /**
   * Call one JNAP action.
   * @returns {Promise<object>} its `output`
   */
  async call(action, input = {}, { auth = true, timeoutMs = this.timeoutMs } = {}) {
    const name = action.split('/').pop();
    const headers = { 'X-JNAP-Action': action };
    if (auth) {
      headers['X-JNAP-Authorization'] = this.authorization;
    }
    let response;
    try {
      response = await this.request(this.url, { method: 'POST', headers, json: input, timeoutMs });
    } catch (err) {
      throw new LinksysError(
        ERROR_KINDS.UNREACHABLE,
        `${name}: no answer (${err.code ?? err.message})`,
        err.code ?? null,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new LinksysError(ERROR_KINDS.AUTH, `${name}: HTTP ${response.status}`);
    }
    if (response.status !== 200) {
      throw new LinksysError(
        response.status === 404 ? ERROR_KINDS.NOT_LINKSYS : ERROR_KINDS.PROTOCOL,
        `${name}: HTTP ${response.status}`,
      );
    }
    let data;
    try {
      data = JSON.parse(response.body);
    } catch {
      throw new LinksysError(ERROR_KINDS.NOT_LINKSYS, `${name}: the answer is not JSON`);
    }
    if (!data || typeof data !== 'object' || typeof data.result !== 'string') {
      throw new LinksysError(ERROR_KINDS.NOT_LINKSYS, `${name}: not a JNAP answer`);
    }
    if (data.result === 'OK') {
      return data.output && typeof data.output === 'object' ? data.output : {};
    }
    if (AUTH_RESULTS.has(data.result)) {
      throw new LinksysError(ERROR_KINDS.AUTH, `${name}: ${data.result}`);
    }
    if (data.result === '_ErrorUnknownAction') {
      throw new LinksysError(ERROR_KINDS.UNSUPPORTED, `${name}: ${data.result}`);
    }
    throw new LinksysError(ERROR_KINDS.PROTOCOL, `${name}: ${data.result}`);
  }

  /**
   * Model, firmware, serial number: answered without the password by the
   * firmware known; asked again with it, should a firmware require it.
   */
  async deviceInfo() {
    try {
      return await this.call(JNAP_ACTIONS.DEVICE_INFO, {}, { auth: false });
    } catch (err) {
      if (err instanceof LinksysError && err.kind === ERROR_KINDS.AUTH) {
        return this.call(JNAP_ACTIONS.DEVICE_INFO);
      }
      throw err;
    }
  }

  /**
   * One reading: the device list and the WAN status, plus the live network
   * connections (Wi-Fi band) when the firmware has them.
   * @param {object} [options]
   * @param {boolean} [options.connections] ask for GetNetworkConnections
   * @returns {Promise<{ devices: object, wan: object, connections: object|null, connectionsError: LinksysError|null }>}
   */
  async read({ connections = true } = {}) {
    const devices = await this.call(JNAP_ACTIONS.DEVICES);
    const wan = await this.call(JNAP_ACTIONS.WAN);
    let live = null;
    let connectionsError = null;
    if (connections) {
      try {
        live = await this.call(JNAP_ACTIONS.CONNECTIONS);
      } catch (err) {
        // Optional: the presence works from GetDevices alone.
        if (!(err instanceof LinksysError) || err.kind === ERROR_KINDS.UNREACHABLE) {
          throw err;
        }
        connectionsError = err;
      }
    }
    return { devices, wan, connections: live, connectionsError };
  }

  /** Restart the router (the whole mesh on a Velop: the primary node restarts it). */
  reboot({ timeoutMs } = {}) {
    return this.call(JNAP_ACTIONS.REBOOT, {}, { timeoutMs });
  }
}
