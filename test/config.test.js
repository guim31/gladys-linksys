// -----------------------------------------------------------------------------
// The configuration (src/config.js): the address typed by the user, the
// defaults, the values cleaned.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseAddress } from '../src/config.js';

test('the address: IP, name, port, URL copied from the browser, IPv6, https', () => {
  const http = (host, port = null) => ({ protocol: 'http:', host, port });
  assert.deepEqual(parseAddress('192.0.2.1'), http('192.0.2.1'));
  assert.deepEqual(parseAddress(' myrouter.local '), http('myrouter.local'));
  assert.deepEqual(parseAddress('192.0.2.1:8080'), http('192.0.2.1', 8080));
  assert.deepEqual(parseAddress('http://192.0.2.1/ui/dynamic/home.html'), http('192.0.2.1'));
  assert.deepEqual(parseAddress('[2001:db8::1]:81'), http('2001:db8::1', 81));
  assert.deepEqual(parseAddress('HTTPS://192.0.2.1'), {
    protocol: 'https:',
    host: '192.0.2.1',
    port: null,
  });
  assert.equal(parseAddress('ftp://192.0.2.1'), null);
  assert.equal(parseAddress('http://admin:pw@192.0.2.1'), null, 'no credentials in the address');
  assert.equal(parseAddress(''), null);
  assert.equal(parseAddress(42), null);
});

test('the defaults of an empty configuration', () => {
  assert.deepEqual(normalizeConfig({}), {
    protocol: 'http:',
    host: null,
    port: null,
    invalidHost: false,
    password: '',
    pollIntervalMs: 30_000,
    awayDelayMs: 5 * 60_000,
    allowCommands: false,
    language: 'fr',
  });
  assert.equal(DEFAULT_CONFIG.allow_commands, false);
  assert.equal(DEFAULT_CONFIG.language, 'fr');
});

test('typed values are cleaned: numbers as strings, bounds, unknown options', () => {
  const config = normalizeConfig({
    host: 'https://192.0.2.1:8443/',
    password: ' spaces kept ',
    poll_interval: '7',
    away_delay: '2,6',
    allow_commands: 'true',
    language: 'it',
  });
  assert.equal(config.protocol, 'https:');
  assert.equal(config.host, '192.0.2.1');
  assert.equal(config.port, 8443);
  assert.equal(config.password, ' spaces kept ');
  assert.equal(config.pollIntervalMs, 30_000);
  assert.equal(config.awayDelayMs, 3 * 60_000);
  assert.equal(config.allowCommands, true);
  assert.equal(config.language, 'fr');
  assert.equal(normalizeConfig({ away_delay: 500 }).awayDelayMs, 60 * 60_000);
  assert.equal(normalizeConfig({ away_delay: -1 }).awayDelayMs, 5 * 60_000);
  assert.equal(normalizeConfig({ host: 'ftp://x' }).invalidHost, true);
  assert.equal(normalizeConfig({ poll_interval: 10 }).pollIntervalMs, 10_000);
});
