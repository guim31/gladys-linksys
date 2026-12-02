// -----------------------------------------------------------------------------
// The hub against the fake Linksys: discovery, states, presence, the scene
// events, the reboot, the failures of the router and the own timer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import {
  FakeLinksys,
  PASSWORD,
  baseConfig,
  createAll,
  createClock,
  createWorld,
  ids,
  later,
} from './helpers/world.js';

const CAMILLE = '00:00:5e:00:53:20';
const NAS = '00:00:5e:00:53:21';
const TABLET = '00:00:5e:00:53:24';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);
const routerFeature = (w, key) => ids(w.gladys).router().feature(key);
const clientFeature = (w, mac, key) => ids(w.gladys).client(mac).feature(key);
const presenceOf = (w, mac) => w.fake.lastState(clientFeature(w, mac, 'presence'));

test('discovery: the router, then the network devices, online ones first', async (t) => {
  const w = await world(t);
  const [router, ...clients] = w.fake.discoveredDevices;
  assert.equal(router.name, 'Linksys EA7500');
  assert.equal(router.external_id, ids(w.gladys).router().device);
  assert.equal(router.should_poll, false);
  assert.deepEqual(
    clients.map((device) => device.name),
    [
      'Camille',
      'LAPTOP-DOMINIQUE (Wi-Fi)',
      'NAS',
      'Device 00:00:5e:00:53:25',
      'LAPTOP-DOMINIQUE (cable)',
      'Tablette des enfants',
    ],
  );
  assert.deepEqual(clients[0].params, [
    { name: 'MAC_ADDRESS', value: CAMILLE },
    { name: 'IP_ADDRESS', value: '192.0.2.20' },
  ]);
  assert.ok(clients.every((device) => device.should_poll === false));
});

test('the router id: its serial number, else its address', async (t) => {
  const device = new FakeLinksys({ password: PASSWORD });
  delete device.data.deviceInfo.serialNumber;
  const w = await world(t, { device });
  assert.equal(
    w.fake.discoveredDevices[0].external_id,
    ids(w.gladys).router('host-192-0-2-1').device,
  );
});

test('states: published for the added devices only, then only when they change', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.states.length, 0, 'nothing before the devices are added');
  await createAll(w);
  assert.equal(w.fake.lastState(routerFeature(w, 'internet')), 1);
  assert.equal(w.fake.lastState(routerFeature(w, 'wan_ip')), '198.51.100.23');
  assert.equal(w.fake.lastState(routerFeature(w, 'firmware_version')), '2.0.8.194281');
  assert.equal(w.fake.lastState(routerFeature(w, 'connected_devices')), 4);
  assert.equal(presenceOf(w, CAMILLE), 1);
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'ip_address')), '192.0.2.20');
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'wifi_band')), '5 GHz');
  assert.equal(w.fake.lastState(clientFeature(w, NAS, 'wifi_band')), 'Cable');
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'last_seen')), '15/10/2026, 12:00');
  const count = w.fake.states.length;
  await later(w, 1);
  assert.equal(w.fake.states.length, count, 'nothing changed within a minute');
  w.router.connect(CAMILLE, { ip: '192.0.2.40', band: '2.4GHz' });
  await later(w, 1);
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'ip_address')), '192.0.2.40');
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'wifi_band')), '2.4 GHz');
});

test('a heartbeat publishes an unchanged value again, a present device more often', async (t) => {
  const w = await world(t);
  await createAll(w);
  const count = (id) => w.fake.states.filter((s) => s.device_feature_external_id === id).length;
  const firmware = routerFeature(w, 'firmware_version');
  const presence = clientFeature(w, CAMILLE, 'presence');
  const [firmwareBefore, presenceBefore] = [count(firmware), count(presence)];
  for (let i = 0; i < 6; i += 1) {
    await later(w, 1);
  }
  assert.equal(count(firmware), firmwareBefore, 'unchanged within 6 minutes');
  assert.ok(count(presence) >= presenceBefore + 2, 'present again every 2 minutes');
  await later(w, 6 * 60);
  assert.equal(count(firmware), firmwareBefore + 1, 'again after 6 hours');
});

test('presence: a departure counts after the delay, an outage of the router changes nothing', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w);
  assert.equal(presenceOf(w, TABLET), undefined, 'not seen yet, delay not over');
  w.router.disconnect(CAMILLE);
  await later(w, 3);
  assert.equal(presenceOf(w, CAMILLE), 1, 'still present within the delay');
  await later(w, 3);
  assert.equal(presenceOf(w, CAMILLE), 0);
  assert.equal(presenceOf(w, TABLET), 0, 'never seen since the start: away after the delay');
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'last_seen')), '15/10/2026, 12:00');

  w.router.goOffline();
  await later(w, 30);
  assert.equal(presenceOf(w, NAS), 1, 'the household is not sent away');
  w.router.goOnline();
  w.router.connect(CAMILLE);
  await later(w, 1);
  assert.equal(presenceOf(w, CAMILLE), 1);
});

test('"Last seen" of a present device moves every 15 minutes, not every reading', async (t) => {
  const w = await world(t);
  await createAll(w);
  const id = clientFeature(w, NAS, 'last_seen');
  const values = () =>
    w.fake.states.filter((s) => s.device_feature_external_id === id).map((s) => s.text);
  for (let i = 0; i < 20; i += 1) {
    await later(w, 1);
  }
  assert.deepEqual(values(), ['15/10/2026, 12:00', '15/10/2026, 12:15']);
});

test('arrival and departure: one event each, never on a first value, with the Gladys name', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 2 }) });
  await createAll(w);
  const camille = w.gladys.devices.find(
    (d) => d.external_id === ids(w.gladys).client(CAMILLE).device,
  );
  await w.fake.deviceUpdated({ ...camille, name: 'Phone of Camille' });
  await later(w, 5);
  assert.equal(presenceOf(w, TABLET), 0);
  assert.equal(events(w, 'device_left').length, 0, 'the tablet, never seen: a first value');
  w.router.disconnect(CAMILLE);
  await later(w, 1);
  await later(w, 2);
  assert.deepEqual(
    events(w, 'device_left').map((e) => e.data),
    [
      {
        device: ids(w.gladys).client(CAMILLE).device,
        device_name: 'Phone of Camille',
        mac: CAMILLE,
        last_seen: '15/10/2026, 12:05',
      },
    ],
  );
  w.router.connect(CAMILLE, { ip: '192.0.2.41', band: '5GHz' });
  await later(w, 1);
  await later(w, 1);
  assert.deepEqual(
    events(w, 'device_arrived').map((e) => e.data),
    [
      {
        device: ids(w.gladys).client(CAMILLE).device,
        device_name: 'Phone of Camille',
        mac: CAMILLE,
        ip: '192.0.2.41',
        band: '5 GHz',
      },
    ],
  );
});

test('Internet down and restored: one event each, with the length of the outage', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.router.setWan(false);
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.fake.lastState(routerFeature(w, 'internet')), 0);
  assert.deepEqual(
    events(w, 'internet_down').map((e) => e.data),
    [{ wan_status: 'Disconnected' }],
  );
  w.router.setWan(true, '198.51.100.99');
  await later(w, 10);
  assert.deepEqual(
    events(w, 'internet_up').map((e) => e.data),
    [{ down_minutes: 11, wan_ip: '198.51.100.99' }],
  );
  assert.equal(w.fake.lastState(routerFeature(w, 'wan_ip')), '198.51.100.99');
});

test('Velop without live connections: the band from the device list, asked once', async (t) => {
  const device = new FakeLinksys({ fixture: 'velop-whw03', password: PASSWORD });
  const w = await world(t, { device });
  await createAll(w);
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.fake.discoveredDevices[0].name, 'Linksys WHW03');
  assert.equal(w.fake.lastState(clientFeature(w, '00:00:5e:00:53:30', 'wifi_band')), '5 GHz');
  const asked = device.requests.filter((r) => r.action.endsWith('/GetNetworkConnections'));
  assert.equal(asked.length, 1);
  const ack = await w.fake.action('test_connection', {});
  assert.match(ack.data.message.en, /from the device list only/);
});

test('a device added in Gladys gets its values at once, and the widget is refreshed', async (t) => {
  const w = await world(t);
  const camille = w.fake.discoveredDevices.find((d) => d.name === 'Camille');
  const refreshes = w.fake.widgetRefreshes.length;
  await w.fake.deviceCreated(camille);
  assert.equal(presenceOf(w, CAMILLE), 1);
  assert.equal(w.fake.lastState(clientFeature(w, CAMILLE, 'wifi_band')), '5 GHz');
  assert.ok(w.fake.widgetRefreshes.length > refreshes);
  assert.equal(events(w, 'device_arrived').length, 0, 'a first value is no arrival');
});

test('a refused password: a status in four languages, tried again 5 minutes later only', async (t) => {
  const w = await world(t, { config: baseConfig({ password: 'wrong-password-123' }) });
  const status = w.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.equal(status.message.fr, "Mot de passe d'administration refusé par le routeur.");
  const before = w.router.requests.length;
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.router.requests.length, before, 'no request within the delay');
  await later(w, 4);
  assert.ok(w.router.requests.length > before);
});

test('an unreachable router: unreachable transport, then local again', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.router.goOffline();
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /does not answer/);
  const transports = () => w.fake.transports.map((t) => t.transport ?? t);
  assert.ok(JSON.stringify(transports()).includes('unreachable'));
  w.router.goOnline();
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('test_connection: a report on success, a red error on failure', async (t) => {
  const w = await world(t);
  const ok = await w.fake.action('test_connection', {});
  assert.equal(ok.success, true);
  assert.match(ok.data.message.fr, /Connecté à Linksys EA7500/);
  assert.match(ok.data.message.de, /4 gerade verbunden, 6 dem Router bekannt/);
  w.router.goOffline();
  const failed = await w.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.equal(failed.error.fr, 'Le routeur ne répond pas à cette adresse.');
  const empty = await world(t, { config: { host: '' } });
  const missing = await empty.fake.action('test_connection', {});
  assert.equal(missing.success, false);
  assert.match(missing.error.fr, /Saisissez l'adresse/);
});

test('reboot: refused while the commands are off, then done once', async (t) => {
  const off = await world(t);
  const refused = await off.fake.sceneAction('reboot_router', {});
  assert.equal(refused.success, false);
  assert.match(refused.error.fr, /Autoriser les commandes/);
  assert.equal(off.router.rebooted, 0);

  const on = await world(t, { config: baseConfig({ allow_commands: true }) });
  const done = await on.fake.sceneAction('reboot_router', {});
  assert.equal(done.success, true);
  assert.equal(on.router.rebooted, 1);

  on.router.goOffline();
  await later(on, 1);
  const down = await on.fake.sceneAction('reboot_router', {});
  assert.equal(down.success, false);
  assert.equal(down.error.es, 'El router no responde en esta dirección.');
});

test('router widget: valid content, the Reboot button only when allowed and not hidden', async (t) => {
  const off = await world(t);
  const plain = await off.fake.widgetGet('router', { settings: {} });
  assert.deepEqual(validateWidgetContent(plain.data.content).errors ?? [], []);
  assert.ok(!plain.data.content.components.some((c) => c.type === 'button'));

  const on = await world(t, { config: baseConfig({ allow_commands: true }) });
  const shown = await on.fake.widgetGet('router', { settings: {}, language: 'fr' });
  const button = shown.data.content.components.find((c) => c.type === 'button');
  assert.equal(button.label, 'Redémarrer');
  assert.equal(button.action.confirm, true);
  const hidden = await on.fake.widgetGet('router', { settings: { show_reboot: false } });
  assert.ok(!hidden.data.content.components.some((c) => c.type === 'button'));
  const tap = await on.fake.widgetAction('router', 'reboot', {});
  assert.equal(tap.success, true);
  assert.equal(on.router.rebooted, 1);

  on.router.goOffline();
  await later(on, 1);
  const down = await on.fake.widgetGet('router', { settings: {} });
  assert.equal(down.data.content.components[1].items[0].color, 'danger');
});

test('presence widget: the Gladys names, present first, the time away', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 0 }) });
  const empty = await w.fake.widgetGet('presence', { settings: {} });
  assert.match(empty.data.content.components[0].text, /Discovery tab/);
  await createAll(w, (d) => d.name === 'Camille' || d.name === 'NAS');
  w.router.disconnect(NAS);
  await later(w, 1);
  await later(w, 120);
  const content = (await w.fake.widgetGet('presence', { settings: {} })).data.content;
  assert.deepEqual(validateWidgetContent(content).errors ?? [], []);
  assert.deepEqual(content.components[0].value, 1);
  assert.deepEqual(
    content.components.at(-1).items.map((item) => `${item.label}: ${item.value}`),
    ['Camille: Present', 'NAS: Away · 2 h'],
  );
  const present = await w.fake.widgetGet('presence', { settings: { show: 'present' } });
  assert.equal(present.data.content.components.at(-1).items.length, 1);
});

test('the container reads the router on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = createClock();
  const w = await world(t, {
    clock,
    timers: true,
    config: baseConfig({ poll_interval: '10' }),
  });
  await createAll(w);
  const before = w.router.requests.length;
  w.router.disconnect(NAS);
  w.router.setWan(false);
  clock.advance(10_000);
  t.mock.timers.tick(10_000);
  await w.hub.polling;
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(w.router.requests.length > before, 'a reading without onPoll');
  assert.equal(w.fake.lastState(routerFeature(w, 'internet')), 0);
});

test('adding a device never swallows the departure of another one', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w, (d) => d.name === 'Camille');
  w.router.disconnect(CAMILLE);
  await later(w, 4);
  w.clock.advance(90_000);
  await w.fake.deviceCreated(w.fake.discoveredDevices.find((d) => d.name === 'NAS'));
  await w.hub.pollAll();
  assert.deepEqual(
    events(w, 'device_left').map((e) => e.data.mac),
    [CAMILLE],
  );
});

test('a device deleted then added again fires nothing from its old record', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w, (d) => d.name === 'Camille');
  const camille = w.gladys.devices.find((d) => d.name === 'Camille');
  await w.fake.deviceDeleted(camille);
  w.router.goOffline();
  await later(w, 60);
  await w.fake.deviceCreated(w.fake.discoveredDevices.find((d) => d.name === 'Camille'));
  await later(w, 10);
  w.router.goOnline();
  await later(w, 1);
  assert.equal(events(w, 'device_left').length, 0);
  assert.equal(events(w, 'device_arrived').length, 0);
});

test('a passing error of GetNetworkConnections keeps asking for it', async (t) => {
  const w = await world(t);
  const handle = w.router.handle.bind(w.router);
  let failures = 1;
  w.router.handle = (url, options) => {
    if (options.headers['X-JNAP-Action'].endsWith('/GetNetworkConnections') && failures > 0) {
      failures -= 1;
      return { status: 500, headers: {}, body: '' };
    }
    return handle(url, options);
  };
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.hub.liveConnections, true);
});

test('router widget: the error before any identity, the name given in Gladys', async (t) => {
  const device = new FakeLinksys({ password: PASSWORD });
  device.goOffline();
  const w = await world(t, { device });
  const down = await w.fake.widgetGet('router', { settings: {} });
  assert.match(down.data.content.components[0].text, /does not answer/);
  assert.equal(down.data.content.components[1].items[0].label, '192.0.2.1');
  device.goOnline();
  await later(w, 1);
  await createAll(w, (d) => d.name === 'Linksys EA7500');
  await w.fake.deviceUpdated({ ...w.gladys.devices[0], name: 'Box du salon' });
  device.goOffline();
  await later(w, 1);
  const named = await w.fake.widgetGet('router', { settings: {} });
  assert.equal(named.data.content.components[1].items[0].label, 'Box du salon');
});

test('reboot: a hang-up is a restart, a refused connection is a failure', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_commands: true }) });
  const handle = w.router.handle.bind(w.router);
  const failWith = (code) => {
    w.router.handle = (url, options) => {
      if (options.headers['X-JNAP-Action'].endsWith('/Reboot')) {
        throw Object.assign(new Error(code), { code });
      }
      return handle(url, options);
    };
  };
  failWith('ECONNRESET');
  assert.equal((await w.fake.sceneAction('reboot_router', {})).success, true);
  failWith('ECONNREFUSED');
  const refused = await w.fake.sceneAction('reboot_router', {});
  assert.equal(refused.success, false);
  assert.equal(refused.error.fr, 'Le routeur ne répond pas à cette adresse.');
});
