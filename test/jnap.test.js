// -----------------------------------------------------------------------------
// The JNAP client and the readers of its answers, against the fake router and
// hand-made answers: headers, error kinds, devices per MAC, nodes left out.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JNAP_ACTIONS, JnapClient, jnapUrl } from '../src/linksys/client.js';
import { ERROR_KINDS } from '../src/linksys/errors.js';
import {
  bandLabel,
  normalizeMac,
  parseClients,
  parseDeviceInfo,
  parseWan,
} from '../src/linksys/model.js';
import { FakeLinksys, HOST, PASSWORD, createNetwork } from './helpers/world.js';

const clientFor = (router, extra = {}) =>
  new JnapClient({
    host: HOST,
    password: PASSWORD,
    request: createNetwork({ [HOST]: router }).request,
    ...extra,
  });

test('the URL and the headers of a JNAP request', async () => {
  assert.equal(jnapUrl({ host: '192.0.2.1' }), 'http://192.0.2.1/JNAP/');
  assert.equal(
    jnapUrl({ protocol: 'https:', host: '2001:db8::1', port: 8443 }),
    'https://[2001:db8::1]:8443/JNAP/',
  );
  const seen = [];
  const client = new JnapClient({
    host: HOST,
    password: 'pw',
    request: async (url, options) => {
      seen.push({ url, ...options });
      return { status: 200, body: '{"result":"OK","output":{"a":1}}' };
    },
  });
  assert.deepEqual(await client.call(JNAP_ACTIONS.DEVICES), { a: 1 });
  await client.deviceInfo();
  assert.equal(seen[0].url, 'http://192.0.2.1/JNAP/');
  assert.equal(seen[0].method, 'POST');
  assert.deepEqual(seen[0].json, {});
  assert.equal(seen[0].headers['X-JNAP-Action'], 'http://linksys.com/jnap/devicelist/GetDevices');
  assert.equal(seen[0].headers['X-JNAP-Authorization'], 'Basic YWRtaW46cHc=');
  assert.equal(seen[1].headers['X-JNAP-Authorization'], undefined, 'GetDeviceInfo is public');
});

test('error kinds: password, unknown action, not JNAP, no answer, HTTP errors', async () => {
  const router = new FakeLinksys({ password: PASSWORD });
  const kindOf = (promise) =>
    promise.then(
      () => null,
      (err) => err.kind,
    );
  assert.equal(await kindOf(clientFor(router, { password: 'wrong' }).read()), ERROR_KINDS.AUTH);
  assert.equal(await kindOf(clientFor(router).call(`${JNAP_ACTIONS.WAN}X`)), 'unsupported');
  router.goOffline();
  assert.equal(await kindOf(clientFor(router).read()), ERROR_KINDS.UNREACHABLE);
  router.goOnline();
  router.notLinksys = true;
  assert.equal(await kindOf(clientFor(router).deviceInfo()), ERROR_KINDS.NOT_LINKSYS);
  const answer = (status, body) =>
    new JnapClient({
      host: HOST,
      password: PASSWORD,
      request: async () => ({ status, body }),
    });
  assert.equal(await kindOf(answer(200, '<html>').deviceInfo()), ERROR_KINDS.NOT_LINKSYS);
  assert.equal(await kindOf(answer(200, '{"x":1}').deviceInfo()), ERROR_KINDS.NOT_LINKSYS);
  assert.equal(await kindOf(answer(401, '').deviceInfo()), ERROR_KINDS.AUTH);
  assert.equal(await kindOf(answer(500, '').deviceInfo()), ERROR_KINDS.PROTOCOL);
  assert.equal(
    await kindOf(answer(200, '{"result":"ErrorPasswordCheckDelayed"}').deviceInfo()),
    ERROR_KINDS.AUTH,
  );
  assert.equal(
    await kindOf(answer(200, '{"result":"_ErrorInvalidInput"}').deviceInfo()),
    ERROR_KINDS.PROTOCOL,
  );
});

test('a message never carries the password nor the authorization header', async () => {
  const client = new JnapClient({
    host: HOST,
    password: PASSWORD,
    request: async () => {
      throw Object.assign(new Error('boom'), { code: 'EHOSTUNREACH' });
    },
  });
  const err = await client.read().catch((error) => error);
  assert.match(err.message, /GetDevices: no answer \(EHOSTUNREACH\)/);
  assert.ok(!err.message.includes(PASSWORD));
  assert.ok(!err.message.includes(client.authorization.split(' ')[1]));
});

test('GetDeviceInfo is asked again with the password if a firmware wants it', async () => {
  const router = new FakeLinksys({ password: PASSWORD });
  const handle = router.handle.bind(router);
  router.handle = (url, options) =>
    options.headers['X-JNAP-Authorization']
      ? handle(url, options)
      : { status: 200, headers: {}, body: '{"result":"_ErrorUnauthorized"}' };
  const info = await clientFor(router).deviceInfo();
  assert.equal(info.modelNumber, 'EA7500');
});

test('clients: a stale entry of the same MAC never hides the connected one', () => {
  const stale = { knownInterfaces: [{ macAddress: '00:00:5e:00:53:50' }], connections: [] };
  const current = {
    friendlyName: 'Current',
    knownInterfaces: [{ macAddress: '00:00:5e:00:53:50' }],
    connections: [{ macAddress: '00:00:5e:00:53:50', ipAddress: '192.0.2.50' }],
  };
  const [client] = parseClients({ devices: [stale, current] });
  assert.equal(client.online, true);
  assert.equal(client.ip, '192.0.2.50');
  assert.equal(client.name, 'Current');
});

test('read: GetNetworkConnections is optional', async () => {
  const velop = new FakeLinksys({ fixture: 'velop-whw03', password: PASSWORD });
  const reading = await clientFor(velop).read();
  assert.equal(reading.connections, null);
  assert.equal(reading.connectionsError.kind, ERROR_KINDS.UNSUPPORTED);
  assert.equal(reading.devices.devices.length, 5);
  const skipped = await clientFor(velop).read({ connections: false });
  assert.equal(skipped.connectionsError, null);
});

test('readers: MAC, band, device info, WAN', () => {
  assert.equal(normalizeMac('00-00-5E-00-53-AB'), '00:00:5e:00:53:ab');
  assert.equal(normalizeMac('00005e0053ab'), '00:00:5e:00:53:ab');
  assert.equal(normalizeMac('00:00:00:00:00:00'), null);
  assert.equal(normalizeMac('00:00:5e:00:53'), null);
  assert.equal(normalizeMac(null), null);
  assert.equal(bandLabel('5GHz'), '5 GHz');
  assert.equal(bandLabel('2.4GHz'), '2.4 GHz');
  assert.equal(bandLabel('6GHz'), '6 GHz');
  assert.equal(bandLabel('60GHz'), null);
  assert.deepEqual(parseDeviceInfo({ modelNumber: 'EA7500', firmwareVersion: ' 2.0.8 ' }), {
    model: 'EA7500',
    manufacturer: null,
    description: null,
    firmware: '2.0.8',
    serial: null,
    hardware: null,
  });
  assert.deepEqual(parseWan({ wanStatus: 'Disconnected', detectedWANType: 'DHCP' }), {
    status: 'Disconnected',
    connected: false,
    ip: null,
    type: 'DHCP',
  });
  assert.equal(parseWan({}).connected, null);
});

test('clients: one per MAC, nodes and the router left out, names, bands, guest', () => {
  const router = new FakeLinksys();
  const clients = parseClients(router.data.devices, router.data.connections);
  const byMac = new Map(clients.map((client) => [client.mac, client]));
  assert.equal(clients.length, 6);
  assert.ok(!byMac.has('00:00:5e:00:53:01'), 'the router itself');
  assert.deepEqual(byMac.get('00:00:5e:00:53:20'), {
    mac: '00:00:5e:00:53:20',
    name: 'Camille',
    ip: '192.0.2.20',
    band: '5 GHz',
    wired: false,
    online: true,
    guest: false,
    interfaces: 1,
  });
  assert.equal(byMac.get('00:00:5e:00:53:21').wired, true);
  assert.equal(byMac.get('00:00:5e:00:53:21').band, null);
  assert.equal(byMac.get('00:00:5e:00:53:22').online, false, 'the cable of the laptop');
  assert.equal(byMac.get('00:00:5e:00:53:23').band, '2.4 GHz');
  assert.equal(byMac.get('00:00:5e:00:53:23').interfaces, 2);
  assert.equal(byMac.get('00:00:5e:00:53:24').online, false);
  assert.equal(byMac.get('00:00:5e:00:53:25').name, null);
  assert.equal(byMac.get('00:00:5e:00:53:25').guest, true);

  const velop = new FakeLinksys({ fixture: 'velop-whw03' });
  const mesh = parseClients(velop.data.devices, null);
  assert.deepEqual(
    mesh.map((client) => client.mac),
    ['00:00:5e:00:53:30', '00:00:5e:00:53:31', '00:00:5e:00:53:32'],
    'the two Velop nodes are left out',
  );
  assert.equal(mesh[0].band, '5 GHz', 'from knownInterfaces without live connections');
  assert.equal(mesh[0].name, "Téléphone d'Alex");
});

test('clients: odd answers do not throw', () => {
  assert.deepEqual(parseClients({}), []);
  assert.deepEqual(
    parseClients({ devices: [null, { knownInterfaces: [{ macAddress: 'x' }] }, { nodeType: '' }] }),
    [],
  );
  const live = parseClients(
    { devices: [{ knownInterfaces: [{ macAddress: '00:00:5e:00:53:40' }], connections: [] }] },
    { connections: [{ macAddress: '00:00:5E:00:53:40' }] },
  );
  assert.equal(live[0].online, true, 'listed in the live connections');
  assert.equal(live[0].wired, true, 'no wireless block: a cable');
  const older = parseClients({
    devices: [
      {
        knownMACAddresses: ['00:00:5E:00:53:41'],
        connections: [{ macAddress: '00:00:5E:00:53:41', ipAddress: '192.0.2.41' }],
        friendlyName: 'Old',
      },
    ],
  });
  assert.equal(older[0].mac, '00:00:5e:00:53:41', 'knownMACAddresses of older firmware');
  assert.equal(older[0].online, true);
  assert.equal(older[0].wired, null);
});
