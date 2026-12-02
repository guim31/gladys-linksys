// -----------------------------------------------------------------------------
// The HTTP request of the client (src/linksys/http.js) against a local server
// on the loopback: the JSON body, and a timeout after the connection (a reboot
// under way) told apart from one before it.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { httpRequest } from '../src/linksys/http.js';

async function serve(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}/JNAP/`;
}

test('a POST with a JSON body and the JNAP headers', async (t) => {
  const url = await serve(t, (request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      response.end(
        JSON.stringify({
          action: request.headers['x-jnap-action'],
          body: Buffer.concat(chunks).toString('utf8'),
        }),
      );
    });
  });
  const answer = await httpRequest(url, { headers: { 'X-JNAP-Action': 'a' }, json: {} });
  assert.equal(answer.status, 200);
  assert.deepEqual(JSON.parse(answer.body), { action: 'a', body: '{}' });
});

test('a router silent after the connection times out with ETIMEDOUT', async (t) => {
  const url = await serve(t, () => {});
  const err = await httpRequest(url, { json: {}, timeoutMs: 200 }).catch((error) => error);
  assert.equal(err.code, 'ETIMEDOUT');
});
