// -----------------------------------------------------------------------------
// The one function the JNAP client uses to reach the network: a POST with a
// JSON body, on node:http or node:https. A Linksys router serves JNAP on plain
// HTTP on the local network; Velop nodes also on HTTPS, with a self-signed
// certificate that cannot be checked (no CA, no stable name): it is accepted,
// the address being the one the user typed for a device of their own network.
//
// The client takes this function as a parameter: the tests replace it with an
// in-memory router (test/helpers/fakeLinksys.js).
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';

// GetDevices of a network with a few hundred devices stays well below this.
const MAX_BODY_BYTES = 8 * 1024 * 1024;

/**
 * @param {string} url absolute http:// or https:// URL
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {Record<string, string>} [options.headers]
 * @param {unknown} [options.json] body, sent as JSON
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, headers: Record<string, string|string[]>, body: string }>}
 */
export function httpRequest(url, { method = 'POST', headers = {}, json, timeoutMs = 10_000 } = {}) {
  const target = new URL(url);
  const secure = target.protocol === 'https:';
  const payload = json === undefined ? undefined : Buffer.from(JSON.stringify(json));
  const requestHeaders = {
    accept: 'application/json',
    ...headers,
    ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
  };

  return new Promise((resolve, reject) => {
    const request = (secure ? https : http).request(
      target,
      {
        method,
        headers: requestHeaders,
        timeout: timeoutMs,
        // Never reuse a socket across routers or credentials.
        agent: false,
        ...(secure ? { rejectUnauthorized: false } : {}),
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            request.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      },
    );
    // Whether the connection was made: a timeout after it means the request
    // left (a reboot under way), before it that the router is not there.
    let connected = false;
    request.on('socket', (socket) => {
      socket.once('connect', () => {
        connected = true;
      });
    });
    request.on('timeout', () => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = connected ? 'ETIMEDOUT' : 'ECONNTIMEOUT';
      request.destroy(error);
    });
    request.on('error', reject);
    request.end(payload);
  });
}
