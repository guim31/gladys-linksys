// -----------------------------------------------------------------------------
// Development check run inside the integration image: the real code
// (src/app.js, src/linksys/http.js) against a fake Linksys reached over the
// network, wired to the SDK's fake Gladys. Prints what Gladys would receive.
//
//   node scripts/docker-check.mjs <router address> <password>
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';

const [host, password] = process.argv.slice(2);
const gladys = createFakeGladys({
  config: { host, password, language: 'fr', allow_commands: true },
});
const app = registerHandlers(gladys, { timers: false });
await gladys.connect();
await app.ready;
console.log('status', JSON.stringify(gladys.fake.connectionStatus));
console.log('discovered', gladys.fake.discoveredDevices.map((d) => d.name).join(' | '));
for (const device of gladys.fake.discoveredDevices) {
  await gladys.fake.deviceCreated(device);
}
const states = gladys.fake.states.map(
  (s) => `${s.device_feature_external_id.split(':').slice(-1)[0]}=${s.text ?? s.state}`,
);
console.log('states', states.join(' '));
const test = await gladys.fake.action('test_connection', {});
console.log('test_connection', test.success, JSON.stringify(test.data?.message?.fr ?? test.error));
const bad = createFakeGladys({ config: { host, password: 'wrong', language: 'fr' } });
const badApp = registerHandlers(bad, { timers: false });
await bad.connect();
await badApp.ready;
console.log('wrong password status', JSON.stringify(bad.fake.connectionStatus));
const reboot = await gladys.fake.sceneAction('reboot_router', {});
console.log('reboot', reboot.success);
await app.stop();
await badApp.stop();
