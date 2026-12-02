// -----------------------------------------------------------------------------
// The Gladys devices of the integration (category/type couples of the core
// table, see test/gladys-rules.test.js):
//
//   - the router: Internet connected (the WAN status), the WAN IP address,
//     the firmware version and the number of devices connected right now;
//   - one device per network device the user adds from the Discovery tab:
//     its presence (presence-sensor/binary: 1 present, 0 away once the
//     departure delay has passed), when it was last seen, its IP address and
//     its Wi-Fi band (or "Cable").
//
// Nothing is controllable as a device feature: the reboot goes through a scene
// action and a widget button, never a switch a voice assistant could flip.
//
// Identities (external ids, permanent):
//   - the router: its serial number (GetDeviceInfo), else its address;
//   - a network device: its MAC address.
//
// Every device is published with should_poll: false: the integration reads
// the router on its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';

export const DEVICE_TYPES = Object.freeze({
  ROUTER: 'router',
  CLIENT: 'client',
});

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  INTERNET: 'internet',
  WAN_IP: 'wan_ip',
  FIRMWARE: 'firmware_version',
  CONNECTED: 'connected_devices',
  PRESENCE: 'presence',
  LAST_SEEN: 'last_seen',
  IP: 'ip_address',
  BAND: 'wifi_band',
});

// Feature and device names, in the language chosen in the configuration
// (Gladys does not tell a device integration the user's language). Frozen at
// creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.INTERNET]: 'Internet connected',
    [FEATURE_KEYS.WAN_IP]: 'WAN IP address',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware version',
    [FEATURE_KEYS.CONNECTED]: 'Connected devices',
    [FEATURE_KEYS.PRESENCE]: 'Presence',
    [FEATURE_KEYS.LAST_SEEN]: 'Last seen',
    [FEATURE_KEYS.IP]: 'IP address',
    [FEATURE_KEYS.BAND]: 'Wi-Fi band',
    wired: 'Cable',
    wiredSuffix: 'cable',
    wifiSuffix: 'Wi-Fi',
    client: (mac) => `Device ${mac}`,
  },
  fr: {
    [FEATURE_KEYS.INTERNET]: 'Internet connecté',
    [FEATURE_KEYS.WAN_IP]: 'Adresse IP WAN',
    [FEATURE_KEYS.FIRMWARE]: 'Version du firmware',
    [FEATURE_KEYS.CONNECTED]: 'Appareils connectés',
    [FEATURE_KEYS.PRESENCE]: 'Présence',
    [FEATURE_KEYS.LAST_SEEN]: 'Vu pour la dernière fois',
    [FEATURE_KEYS.IP]: 'Adresse IP',
    [FEATURE_KEYS.BAND]: 'Bande Wi-Fi',
    wired: 'Câble',
    wiredSuffix: 'câble',
    wifiSuffix: 'Wi-Fi',
    client: (mac) => `Appareil ${mac}`,
  },
  de: {
    [FEATURE_KEYS.INTERNET]: 'Internet verbunden',
    [FEATURE_KEYS.WAN_IP]: 'WAN-IP-Adresse',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware-Version',
    [FEATURE_KEYS.CONNECTED]: 'Verbundene Geräte',
    [FEATURE_KEYS.PRESENCE]: 'Anwesenheit',
    [FEATURE_KEYS.LAST_SEEN]: 'Zuletzt gesehen',
    [FEATURE_KEYS.IP]: 'IP-Adresse',
    [FEATURE_KEYS.BAND]: 'WLAN-Band',
    wired: 'Kabel',
    wiredSuffix: 'Kabel',
    wifiSuffix: 'WLAN',
    client: (mac) => `Gerät ${mac}`,
  },
  es: {
    [FEATURE_KEYS.INTERNET]: 'Internet conectado',
    [FEATURE_KEYS.WAN_IP]: 'Dirección IP WAN',
    [FEATURE_KEYS.FIRMWARE]: 'Versión del firmware',
    [FEATURE_KEYS.CONNECTED]: 'Dispositivos conectados',
    [FEATURE_KEYS.PRESENCE]: 'Presencia',
    [FEATURE_KEYS.LAST_SEEN]: 'Visto por última vez',
    [FEATURE_KEYS.IP]: 'Dirección IP',
    [FEATURE_KEYS.BAND]: 'Banda Wi-Fi',
    wired: 'Cable',
    wiredSuffix: 'cable',
    wifiSuffix: 'Wi-Fi',
    client: (mac) => `Dispositivo ${mac}`,
  },
};

export const names = (language) => NAMES[language] ?? NAMES.en;

// Display bound of the counter (the core never applies it on write).
const MAX_CLIENTS = 1000;

const sensor = (definition) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...definition,
});

const textFeature = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    keep_history: false,
    min: 0,
    max: 0,
  });

/** A text usable in an external id: lowercase letters, digits and dashes. */
export function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const routerIds = (gladys, routerId) => gladys.externalIds(DEVICE_TYPES.ROUTER, routerId);
export const clientIds = (gladys, mac) =>
  gladys.externalIds(DEVICE_TYPES.CLIENT, mac.toLowerCase());

/**
 * What kind of device an external id is, and its platform id.
 * @returns {{ type: string, id: string }|null}
 */
export function parseDeviceId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const type of Object.values(DEVICE_TYPES)) {
    const prefix = gladys.externalIds(type, '').device;
    if (externalId.startsWith(prefix) && externalId.length > prefix.length) {
      return { type, id: externalId.slice(prefix.length) };
    }
  }
  return null;
}

/** "Linksys EA7500", "Linksys WHW03". */
export function routerName(router) {
  const model = router?.model;
  if (!model) {
    return 'Linksys';
  }
  return (/linksys/i.test(model) ? model : `Linksys ${model}`).slice(0, 60);
}

/** The features of the router device. */
export function routerFeatures(gladys, router, language) {
  const ids = routerIds(gladys, router.id);
  const n = names(language);
  const feature = (key, definition) => ({
    ...definition,
    name: n[key],
    external_id: ids.feature(key),
  });
  return [
    feature(
      FEATURE_KEYS.INTERNET,
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.INPUT,
        type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        min: 0,
        max: 1,
      }),
    ),
    feature(FEATURE_KEYS.WAN_IP, textFeature()),
    feature(FEATURE_KEYS.FIRMWARE, textFeature()),
    feature(
      FEATURE_KEYS.CONNECTED,
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
        min: 0,
        max: MAX_CLIENTS,
      }),
    ),
  ];
}

/** The discovery payload of the router. */
export function buildRouterDevice(gladys, router, language) {
  return {
    name: routerName(router),
    external_id: routerIds(gladys, router.id).device,
    model: router.model ?? undefined,
    should_poll: false,
    params: [
      { name: 'ROUTER_ADDRESS', value: router.host },
      ...(router.model ? [{ name: 'MODEL', value: router.model }] : []),
    ],
    features: routerFeatures(gladys, router, language),
  };
}

/**
 * The name proposed for a network device: its name in the router, with the
 * kind of link when the router knows several interfaces for it; else its MAC.
 */
export function clientName(client, language) {
  const n = names(language);
  if (!client.name) {
    return n.client(client.mac).slice(0, 60);
  }
  if ((client.interfaces ?? 1) > 1 && client.wired !== null && client.wired !== undefined) {
    const suffix = client.wired ? n.wiredSuffix : n.wifiSuffix;
    return `${client.name.slice(0, 60 - suffix.length - 3)} (${suffix})`;
  }
  return client.name.slice(0, 60);
}

/** The features of a network device. */
export function clientFeatures(gladys, mac, language) {
  const ids = clientIds(gladys, mac);
  const n = names(language);
  const feature = (key, definition) => ({
    ...definition,
    name: n[key],
    external_id: ids.feature(key),
  });
  return [
    feature(
      FEATURE_KEYS.PRESENCE,
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.PRESENCE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        min: 0,
        max: 1,
      }),
    ),
    feature(FEATURE_KEYS.LAST_SEEN, textFeature()),
    feature(FEATURE_KEYS.IP, textFeature()),
    feature(FEATURE_KEYS.BAND, textFeature()),
  ];
}

/**
 * The discovery payload of a network device.
 * @param {object} client { mac, ip, name, wired, interfaces }
 */
export function buildClientDevice(gladys, client, language) {
  return {
    name: clientName(client, language),
    external_id: clientIds(gladys, client.mac).device,
    should_poll: false,
    params: [
      { name: 'MAC_ADDRESS', value: client.mac },
      ...(client.ip ? [{ name: 'IP_ADDRESS', value: client.ip }] : []),
    ],
    features: clientFeatures(gladys, client.mac, language),
  };
}

/** The value of a param of a device received from Gladys. */
export const paramOf = (device, name) =>
  (device?.params ?? []).find((param) => param.name === name)?.value ?? null;
