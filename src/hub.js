// -----------------------------------------------------------------------------
// The Linksys hub: the router read over JNAP on a timer of the container (the
// interval chosen in the configuration), its states published to Gladys when
// they change, its scene events fired on transitions (Internet down and back,
// a followed device arriving or leaving), and the reboot command of the scene
// action and the widget.
//
// Gladys never polls these devices (should_poll: false): Gladys 5.2 does not
// reliably poll external devices (GladysAssistant/Gladys#3198), and the scene
// events must fire whatever Gladys polls. (Adapted from guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import {
  DEVICE_TYPES,
  FEATURE_KEYS,
  buildClientDevice,
  buildRouterDevice,
  clientIds,
  names,
  paramOf,
  parseDeviceId,
  routerIds,
  routerName,
  slugify,
} from './devices.js';
import { PresenceTracker } from './presence.js';
import { JnapClient } from './linksys/client.js';
import { ERROR_KINDS, LinksysError } from './linksys/errors.js';
import { normalizeMac, parseClients, parseDeviceInfo, parseWan } from './linksys/model.js';
import {
  ACTION_TEXT,
  ActionFailure,
  CONNECTION_TEXT,
  ERROR_TEXT,
  REPORT_TEXT,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'linksys-hub' });

export const WIDGET_KEYS = Object.freeze({
  ROUTER: 'router',
  PRESENCE: 'presence',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  ARRIVED: 'device_arrived',
  LEFT: 'device_left',
  INTERNET_DOWN: 'internet_down',
  INTERNET_UP: 'internet_up',
});

export const HUB_TIMINGS = {
  // The discovery list follows the devices of the router, at most this often.
  discoveryMs: 5 * 60_000,
  // A refused password is tried again this late, not at every reading: each
  // try is a failed check, and the router delays the next ones.
  authRetryMs: 5 * 60_000,
  // Model and firmware are read again this often (a firmware update).
  identityMs: 6 * 60 * 60_000,
  // A present device is published again this often: the "Check presence"
  // scene action of Gladys reads the date of the last value received.
  presentRefreshMs: 2 * 60_000,
  // "Last seen" of a present device moves at most this often.
  lastSeenStepMs: 15 * 60_000,
  // Any other unchanged value is published again this often, so Gladys never
  // shows it as "no recent value".
  heartbeatMs: 6 * 60 * 60_000,
  // A reboot answers before restarting, or hangs up: never wait long.
  commandTimeoutMs: 15_000,
};

const MAX_STATES_PER_REQUEST = 100;
const MAX_DISCOVERED_CLIENTS = 250;

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/** "02/12/2026 18:30" in the language of the names, in the time zone of Gladys (TZ). */
export function formatTime(ms, language) {
  return new Intl.DateTimeFormat(LOCALES[language] ?? LOCALES.en, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(ms));
}

const sessionSignature = (config) =>
  JSON.stringify([config.protocol, config.host, config.port, config.password]);

export class LinksysHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} [options.seams] { request, timeoutMs } network seams (tests)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, seams = {}, timers = true, timings, now }) {
    this.gladys = gladys;
    this.seams = seams;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.signature = null;
    this.router = null;
    this.resetReading();
    /** Last value published per feature external id: { key, at }. */
    this.published = new Map();
    this.transports = new Map();
    this.connection = null;
    this.discoveryKey = null;
    this.discoveryAt = 0;
    this.pollTimer = null;
    this.polling = null;
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  /** Forget what was read from the router (a new router, new credentials). */
  resetReading() {
    this.snapshot = { reachable: null, error: null, wan: null, online: null, known: null };
    this.identityAt = 0;
    this.liveConnections = null;
    this.internetDownSince = null;
    /** The devices of the last reading, by MAC. */
    this.clients = new Map();
    /** Last IP and band seen, by MAC (kept while the device is away). */
    this.lastKnown = new Map();
    /** "Last seen" shown in Gladys, by MAC (ms). */
    this.lastSeenShown = new Map();
    this.retryAfter = 0;
    this.presence = new PresenceTracker({
      awayDelayMs: this.config?.awayDelayMs ?? 0,
      now: () => this.now(),
    });
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (router connected, lost, back, Internet
  // down and back, user commands). A problem that repeats every reading is
  // logged once, then at debug until it clears. Never the password.

  problem(key, message, level = 'warn') {
    if (this.warned.has(key)) {
      logger.debug(message);
      return;
    }
    this.warned.add(key);
    logger[level](message);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    await this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transports.clear();
    this.connection = null;
    this.discoveryKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const signature = sessionSignature(config);
    if (signature !== this.signature) {
      this.signature = signature;
      await this.polling?.catch(() => {});
      this.client = null;
      if (previous?.host !== config.host) {
        this.router = null;
      }
      this.resetReading();
      this.warned.clear();
    }
    this.presence.awayDelayMs = config.awayDelayMs;
    // The names may have changed language.
    this.discoveryKey = null;
    await this.pollAll();
    this.schedulePoll();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.polling?.catch(() => {});
  }

  ready() {
    return Boolean(this.config?.host && this.config.password);
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.ready()) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', `Reading failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  // --- Reading the router ------------------------------------------------------

  /** One reading; concurrent calls share it. */
  pollAll() {
    this.polling ??= this.poll().finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** Gladys asks for a refresh (onPoll): a reading covers every device. */
  async pollDevice() {
    if (!this.timersEnabled || !this.pollTimer) {
      await this.pollAll();
    }
  }

  async poll() {
    if (!this.ready()) {
      await this.publishConnectionStatus();
      return;
    }
    if (this.now() < this.retryAfter) {
      return;
    }
    let reading;
    try {
      this.client ??= new JnapClient({
        protocol: this.config.protocol,
        host: this.config.host,
        port: this.config.port,
        password: this.config.password,
        request: this.seams.request,
        timeoutMs: this.seams.timeoutMs,
      });
      if (!this.router || this.now() - this.identityAt >= this.timings.identityMs) {
        await this.readIdentity();
      }
      reading = await this.client.read({ connections: this.liveConnections !== false });
    } catch (err) {
      if (!(err instanceof LinksysError)) {
        throw err;
      }
      await this.applyFailure(err);
      return;
    }
    await this.applyReading(reading);
  }

  /** What identifies the router: GetDeviceInfo, answered without the password. */
  async readIdentity() {
    const info = parseDeviceInfo(await this.client.deviceInfo());
    const id = info.serial ? slugify(info.serial) : `host-${slugify(this.config.host)}`;
    if (this.router && this.router.id !== id) {
      // Another router at the same address: start over.
      this.resetReading();
    }
    this.router = {
      id,
      host: this.config.host,
      model: info.model,
      firmware: info.firmware,
    };
    this.identityAt = this.now();
  }

  label() {
    return this.router ? routerName(this.router) : `Router ${this.config.host}`;
  }

  async applyFailure(err) {
    const wasError = this.snapshot.error?.kind;
    const wasReachable = this.snapshot.reachable;
    this.snapshot.error = { kind: err.kind, message: err.message };
    this.snapshot.reachable = false;
    // One warning when the problem starts (or changes), not one per reading.
    if (wasError !== err.kind) {
      logger.warn(`${this.label()}: ${err.message}`);
    } else {
      logger.debug(`${this.label()}: ${err.message} (again)`);
    }
    if (err.kind === ERROR_KINDS.AUTH) {
      this.retryAfter = this.now() + this.timings.authRetryMs;
    }
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (wasReachable !== false) {
      this.refreshWidgets();
    }
  }

  async applyReading(reading) {
    const now = this.now();
    if (this.snapshot.error) {
      logger.info(`${this.label()}: connection restored`);
    } else if (this.snapshot.reachable !== true) {
      logger.info(`${this.label()}: connected (firmware ${this.router.firmware ?? '?'})`);
    }
    this.snapshot.error = null;
    this.snapshot.reachable = true;
    this.retryAfter = 0;

    if (reading.connectionsError?.kind === ERROR_KINDS.UNSUPPORTED) {
      // An older firmware: the bands come from the device list alone.
      this.liveConnections = false;
      logger.debug(`GetNetworkConnections not used: ${reading.connectionsError.message}`);
    } else if (reading.connectionsError) {
      // A passing error: asked again at the next reading.
      logger.debug(`GetNetworkConnections failed: ${reading.connectionsError.message}`);
    } else if (reading.connections) {
      this.liveConnections = true;
    }

    const widgetsChanged = new Set();
    await this.applyWan(parseWan(reading.wan), now, widgetsChanged);

    const clients = parseClients(reading.devices, reading.connections);
    this.clients = new Map(clients.map((client) => [client.mac, client]));
    for (const client of clients) {
      if (client.online) {
        this.lastKnown.set(client.mac, {
          ip: client.ip ?? this.lastKnown.get(client.mac)?.ip ?? null,
          band: client.band,
          wired: client.wired,
        });
      }
    }
    const online = clients.filter((client) => client.online).length;
    if (online !== this.snapshot.online) {
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
    }
    this.snapshot.online = online;
    this.snapshot.known = clients.length;

    const changes = this.presence.update(this.followedClients(), this.clients);
    this.updateLastSeen(changes);
    if (changes.length > 0) {
      widgetsChanged.add(WIDGET_KEYS.PRESENCE);
    }
    await this.firePresence(changes);

    await this.publishDevices();
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    for (const key of widgetsChanged) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  /** Internet connected or not: one event per transition, never on the first reading. */
  async applyWan(wan, now, widgetsChanged) {
    const before = this.snapshot.wan;
    this.snapshot.wan = wan;
    if (!before || before.connected === null) {
      if (wan.connected === false) {
        this.internetDownSince = now;
      }
      if (before?.connected !== wan.connected) {
        widgetsChanged.add(WIDGET_KEYS.ROUTER);
      }
      return;
    }
    if (before.ip !== wan.ip) {
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
    }
    if (before.connected === true && wan.connected === false) {
      this.internetDownSince = now;
      logger.info(`${this.label()}: Internet is down (${wan.status})`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      await this.fire(TRIGGERS.INTERNET_DOWN, { wan_status: wan.status });
    } else if (before.connected === false && wan.connected === true) {
      const since = this.internetDownSince ?? now;
      this.internetDownSince = null;
      const downMinutes = Math.round((now - since) / 60_000);
      logger.info(`${this.label()}: Internet is back after ${downMinutes} min`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      await this.fire(TRIGGERS.INTERNET_UP, { down_minutes: downMinutes, wan_ip: wan.ip });
    }
  }

  /** "Last seen": the time of the departure, or at most every 15 minutes while present. */
  updateLastSeen(changes) {
    const changed = new Set(changes.map((change) => change.mac));
    for (const mac of this.followedClients()) {
      const lastSeen = this.presence.get(mac)?.lastSeen ?? null;
      if (lastSeen === null) {
        continue;
      }
      const shown = this.lastSeenShown.get(mac);
      if (
        shown === undefined ||
        changed.has(mac) ||
        lastSeen - shown >= this.timings.lastSeenStepMs
      ) {
        this.lastSeenShown.set(mac, lastSeen);
      }
    }
  }

  /** "Device arrived" / "Device left", for the followed devices, never on a first value. */
  async firePresence(changes) {
    for (const { mac, before, present } of changes) {
      if (before === null) {
        continue;
      }
      const externalId = clientIds(this.gladys, mac).device;
      const deviceName = this.gladysName(mac);
      if (present === 1) {
        const known = this.lastKnown.get(mac);
        await this.fire(TRIGGERS.ARRIVED, {
          device: externalId,
          device_name: deviceName,
          mac,
          ip: known?.ip ?? null,
          band: known ? this.linkLabel(known) : null,
        });
      } else {
        const lastSeen = this.presence.get(mac)?.lastSeen;
        await this.fire(TRIGGERS.LEFT, {
          device: externalId,
          device_name: deviceName,
          mac,
          last_seen: lastSeen ? formatTime(lastSeen, this.config.language) : null,
        });
      }
    }
  }

  /** The name the user gave the device in Gladys. */
  gladysName(mac) {
    const id = clientIds(this.gladys, mac).device;
    const device = (this.gladys.devices ?? []).find((item) => item.external_id === id);
    return device?.name ?? this.clients.get(mac)?.name ?? mac;
  }

  /** "5 GHz", "Cable", or null when unknown. */
  linkLabel(known) {
    if (known.wired === true) {
      return names(this.config.language).wired;
    }
    return known.band ?? null;
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Devices -------------------------------------------------------------------

  /** The devices the user added to Gladys, by type. */
  createdDevices(type) {
    return (this.gladys.devices ?? []).filter(
      (device) => parseDeviceId(this.gladys, device.external_id)?.type === type,
    );
  }

  /** MAC addresses of the network devices added to Gladys. */
  followedClients() {
    const macs = [];
    for (const device of this.createdDevices(DEVICE_TYPES.CLIENT)) {
      const mac = this.followedMac(device);
      if (mac) {
        macs.push(mac);
      }
    }
    return macs;
  }

  discoveredClients() {
    const followed = new Set(this.followedClients());
    const list = [...this.clients.values()];
    // The followed ones first (always listed), then the ones online, then by name.
    list.sort(
      (a, b) =>
        Number(followed.has(b.mac)) - Number(followed.has(a.mac)) ||
        Number(b.online) - Number(a.online) ||
        Number(Boolean(b.name)) - Number(Boolean(a.name)) ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.mac.localeCompare(b.mac),
    );
    const result = list.slice(0, MAX_DISCOVERED_CLIENTS);
    for (const mac of followed) {
      if (!this.clients.has(mac)) {
        result.push({ mac, ip: null, name: null });
      }
    }
    return result;
  }

  async publishDevices({ force = false } = {}) {
    const language = this.config.language;
    const devices = [];
    if (this.router) {
      devices.push(buildRouterDevice(this.gladys, this.router, language));
    }
    const clients = this.discoveredClients();
    devices.push(...clients.map((client) => buildClientDevice(this.gladys, client, language)));

    // The router publishes at once; the device list at most every few minutes.
    const structure = JSON.stringify(devices.slice(0, devices.length - clients.length));
    const members = devices
      .slice(devices.length - clients.length)
      .map((device) => `${device.external_id}=${device.name}`)
      .sort()
      .join(',');
    const key = `${structure}|${members}`;
    if (!force && key === this.discoveryKey) {
      return;
    }
    const structureChanged = !this.discoveryKey?.startsWith(`${structure}|`);
    if (!force && !structureChanged && this.now() - this.discoveryAt < this.timings.discoveryMs) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discoveryKey = key;
      this.discoveryAt = this.now();
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the router, publish everything again. */
  async rediscover() {
    await this.pollAll();
    await this.publishDevices({ force: true });
  }

  /** The user added a device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    for (const feature of device.features ?? []) {
      this.published.delete(feature.external_id);
    }
    const parsed = parseDeviceId(this.gladys, device.external_id);
    const mac = parsed?.type === DEVICE_TYPES.CLIENT ? this.followedMac(device) : null;
    if (mac) {
      // A device added again starts afresh: no event from an old record.
      this.forget(mac);
      if (this.snapshot.reachable) {
        // Follow it at once, from the last reading (no event: a first value);
        // the other devices wait for the next reading, which fires theirs.
        this.updateLastSeen(this.presence.update([mac], this.clients));
      }
    }
    await this.publishStates();
    if (parsed) {
      this.gladys.requestWidgetRefresh(
        parsed.type === DEVICE_TYPES.CLIENT ? WIDGET_KEYS.PRESENCE : WIDGET_KEYS.ROUTER,
      );
    }
  }

  /** A device renamed in Gladys: the widgets show the Gladys names. */
  onDeviceChanged(device) {
    const parsed = parseDeviceId(this.gladys, device?.external_id);
    if (parsed) {
      this.gladys.requestWidgetRefresh(
        parsed.type === DEVICE_TYPES.CLIENT ? WIDGET_KEYS.PRESENCE : WIDGET_KEYS.ROUTER,
      );
    }
  }

  /** A device deleted in Gladys: its presence is forgotten, the widgets refreshed. */
  onDeviceDeleted(device) {
    const parsed = parseDeviceId(this.gladys, device?.external_id);
    if (parsed?.type === DEVICE_TYPES.CLIENT) {
      const mac = this.followedMac(device);
      if (mac) {
        this.forget(mac);
      }
    }
    this.onDeviceChanged(device);
  }

  /** The MAC address of a network device of Gladys. */
  followedMac(device) {
    return (
      normalizeMac(paramOf(device, 'MAC_ADDRESS')) ??
      normalizeMac(parseDeviceId(this.gladys, device.external_id)?.id)
    );
  }

  forget(mac) {
    this.presence.records.delete(mac);
    this.lastSeenShown.delete(mac);
    for (const key of [FEATURE_KEYS.PRESENCE, FEATURE_KEYS.LAST_SEEN]) {
      this.published.delete(clientIds(this.gladys, mac).feature(key));
    }
  }

  /** The name of the router: the one given in Gladys, else its model. */
  routerLabel() {
    if (!this.router) {
      return routerName(null);
    }
    const id = routerIds(this.gladys, this.router.id).device;
    const device = (this.gladys.devices ?? []).find((item) => item.external_id === id);
    return device?.name || routerName(this.router);
  }

  // --- Publishing to Gladys ------------------------------------------------------------

  /** Every value to publish: { externalId, value, heartbeat }. */
  stateEntries() {
    const entries = [];
    const add = (externalId, value, heartbeat = this.timings.heartbeatMs) => {
      if (value === null || value === undefined) {
        return;
      }
      entries.push({ externalId, value, heartbeat });
    };
    const textOf = (value) => (value ? { text: value } : null);
    if (this.router && this.snapshot.reachable) {
      const ids = routerIds(this.gladys, this.router.id);
      const { wan, online } = this.snapshot;
      if (wan?.connected !== null && wan?.connected !== undefined) {
        add(ids.feature(FEATURE_KEYS.INTERNET), wan.connected ? 1 : 0);
      }
      add(ids.feature(FEATURE_KEYS.WAN_IP), textOf(wan?.ip));
      add(ids.feature(FEATURE_KEYS.FIRMWARE), textOf(this.router.firmware));
      add(ids.feature(FEATURE_KEYS.CONNECTED), online);
    }
    for (const mac of this.followedClients()) {
      const ids = clientIds(this.gladys, mac);
      const present = this.presence.presence(mac);
      add(
        ids.feature(FEATURE_KEYS.PRESENCE),
        present,
        present === 1 ? this.timings.presentRefreshMs : this.timings.heartbeatMs,
      );
      const shown = this.lastSeenShown.get(mac);
      if (shown !== undefined) {
        add(ids.feature(FEATURE_KEYS.LAST_SEEN), textOf(formatTime(shown, this.config.language)));
      }
      const known = this.lastKnown.get(mac);
      if (known) {
        add(ids.feature(FEATURE_KEYS.IP), textOf(known.ip));
        add(ids.feature(FEATURE_KEYS.BAND), textOf(this.linkLabel(known)));
      }
    }
    return entries;
  }

  /** Publish the values that changed (or whose heartbeat is due), for the added devices only. */
  async publishStates() {
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const now = this.now();
    const keyOf = (value) => (typeof value === 'object' ? `text:${value.text}` : value);
    const due = this.stateEntries().filter(({ externalId, value, heartbeat }) => {
      if (!created.has(externalId)) {
        return false; // Gladys would drop it, and count it in its quota
      }
      const last = this.published.get(externalId);
      return !last || last.key !== keyOf(value) || now - last.at >= heartbeat;
    });
    for (let at = 0; at < due.length; at += MAX_STATES_PER_REQUEST) {
      const batch = due.slice(at, at + MAX_STATES_PER_REQUEST);
      try {
        await this.gladys.publishStates(
          batch.map(({ externalId, value }) =>
            typeof value === 'object'
              ? { device_feature_external_id: externalId, text: value.text }
              : { device_feature_external_id: externalId, state: value },
          ),
        );
        for (const { externalId, value } of batch) {
          this.published.set(externalId, { key: keyOf(value), at: now });
        }
        this.resolved('states');
      } catch (err) {
        this.problem('states', `States refused by Gladys: ${err.message}`);
      }
    }
  }

  async publishTransports() {
    if (this.snapshot.reachable === null || !this.router) {
      return;
    }
    const transport = this.snapshot.reachable
      ? DEVICE_TRANSPORTS.LOCAL
      : DEVICE_TRANSPORTS.UNREACHABLE;
    const id = routerIds(this.gladys, this.router.id).device;
    if (this.transports.get(id) === transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([{ external_id: id, transport }]);
      this.transports.set(id, transport);
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The status under the integration name. */
  connectionStatus() {
    if (!this.config.host) {
      return {
        connected: false,
        message: this.config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost,
      };
    }
    if (!this.config.password) {
      return { connected: false, message: CONNECTION_TEXT.noPassword };
    }
    if (this.snapshot.error) {
      return { connected: false, message: ERROR_TEXT[this.snapshot.error.kind] };
    }
    if (this.snapshot.reachable) {
      return { connected: true };
    }
    return { connected: false, message: CONNECTION_TEXT.connecting };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Commands --------------------------------------------------------------------------

  /** Restart the router (the whole mesh on a Velop). */
  async reboot() {
    if (!this.config?.allowCommands) {
      throw new ActionFailure(ACTION_TEXT.disabled);
    }
    if (!this.ready()) {
      throw new ActionFailure(this.connectionStatus().message);
    }
    if (!this.snapshot.reachable) {
      this.retryAfter = 0;
      await this.pollAll();
    }
    if (!this.snapshot.reachable || !this.client) {
      throw new ActionFailure(
        ERROR_TEXT[this.snapshot.error?.kind ?? ERROR_KINDS.UNREACHABLE] ?? ERROR_TEXT.protocol,
      );
    }
    try {
      await this.client.reboot({ timeoutMs: this.timings.commandTimeoutMs });
    } catch (err) {
      // The router may hang up or go silent before answering: it is
      // restarting. A refused or unrouted connection means nothing was sent.
      const restarting =
        err instanceof LinksysError &&
        err.kind === ERROR_KINDS.UNREACHABLE &&
        ['ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(err.code);
      if (!restarting) {
        logger.warn(`Reboot refused: ${err.message}`);
        throw new ActionFailure(ERROR_TEXT[err.kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL]);
      }
    }
    logger.info(`${this.label()}: reboot requested`);
    return { rebooting: true };
  }

  // --- Reports ---------------------------------------------------------------------------

  /** "Test the connection": read everything again, at once. */
  async testConnection() {
    await this.polling?.catch(() => {});
    this.retryAfter = 0;
    this.identityAt = 0;
    await this.pollAll();
    if (!this.ready() || !this.snapshot.reachable) {
      throw new ActionFailure(
        this.connectionStatus().message ?? ERROR_TEXT[ERROR_KINDS.UNREACHABLE],
      );
    }
    const message = {};
    for (const language of Object.keys(REPORT_TEXT)) {
      message[language] = this.report(language);
    }
    logger.info(`${this.label()}: connection tested`);
    return message;
  }

  report(language) {
    const text = REPORT_TEXT[language];
    const { wan, online, known } = this.snapshot;
    const lines = [text.connected(routerName(this.router), this.router.firmware ?? '?')];
    if (wan?.connected === true) {
      lines.push(text.internetOn(wan.ip ?? '?'));
    } else if (wan?.connected === false) {
      lines.push(text.internetOff(wan.status));
    } else {
      lines.push(text.internetUnknown);
    }
    lines.push(text.clients(online ?? 0, known ?? 0));
    lines.push(this.liveConnections ? text.linksOn : text.linksOff);
    lines.push(this.config.allowCommands ? text.commandsOn : text.commandsOff);
    return lines.join('\n').slice(0, 2000);
  }

  /** The text of a configuration that cannot work yet, or null. */
  notConfigured() {
    return this.ready() ? null : this.connectionStatus().message;
  }

  text(table) {
    return pick(table, this.config?.language);
  }
}
