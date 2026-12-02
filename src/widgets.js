// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+):
//
//   - `router`: the devices connected right now, Internet (with the WAN
//     address), the firmware version; when the commands are allowed, a
//     Reboot button with confirmation, which a widget setting hides;
//   - `presence`: the devices followed as presence sensors, present first,
//     with the time since a device left.
//
// Every figure is sent as a value, not bound to a device feature: the widgets
// work before the devices are added to Gladys. Budget of the core: 8
// components, 2 texts at most, 10 status rows. (Adapted from guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES, parseDeviceId } from './devices.js';
import { WIDGET_KEYS } from './hub.js';
import { ERROR_KINDS } from './linksys/errors.js';
import { normalizeMac } from './linksys/model.js';
import { ERROR_TEXT, pick } from './texts.js';

// Action keys of the buttons: permanent once published.
export const ACTIONS = Object.freeze({
  REBOOT: 'reboot',
});
const MAX_ROWS = 10;

export const TEXT = {
  waiting: {
    en: 'Waiting for the first reading of the router…',
    fr: 'En attente de la première lecture du routeur…',
    de: 'Warte auf die erste Abfrage des Routers…',
    es: 'Esperando la primera lectura del router…',
  },
  noClient: {
    en: 'No device followed: add them from the Discovery tab of the integration.',
    fr: "Aucun appareil suivi : ajoutez-les depuis l'onglet Découverte de l'intégration.",
    de: 'Kein Gerät verfolgt: Füge sie im Tab „Entdecken“ der Integration hinzu.',
    es: 'Ningún dispositivo seguido: añádalos desde la pestaña Descubrir de la integración.',
  },
  nobody: {
    en: 'No followed device is present.',
    fr: "Aucun appareil suivi n'est présent.",
    de: 'Kein verfolgtes Gerät ist anwesend.',
    es: 'Ningún dispositivo seguido está presente.',
  },
  more: {
    en: 'more devices',
    fr: 'autres appareils',
    de: 'weitere Geräte',
    es: 'dispositivos más',
  },
  devices: { en: 'Connected', fr: 'Connectés', de: 'Verbunden', es: 'Conectados' },
  present: { en: 'Present', fr: 'Présents', de: 'Anwesend', es: 'Presentes' },
  internet: { en: 'Internet', fr: 'Internet', de: 'Internet', es: 'Internet' },
  firmware: { en: 'Firmware', fr: 'Firmware', de: 'Firmware', es: 'Firmware' },
  connected: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
  disconnected: { en: 'Down', fr: 'Coupé', de: 'Getrennt', es: 'Cortado' },
  unreachable: {
    en: 'Unreachable',
    fr: 'Injoignable',
    de: 'Nicht erreichbar',
    es: 'Inaccesible',
  },
  error: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
  isPresent: { en: 'Present', fr: 'Présent', de: 'Anwesend', es: 'Presente' },
  isAway: { en: 'Away', fr: 'Absent', de: 'Abwesend', es: 'Ausente' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
  reboot: { en: 'Reboot', fr: 'Redémarrer', de: 'Neu starten', es: 'Reiniciar' },
};

// Short time units, for "Away · 2 h".
const UNITS = {
  en: { m: 'min', h: 'h', d: 'd' },
  fr: { m: 'min', h: 'h', d: 'j' },
  de: { m: 'min', h: 'h', d: 'T' },
  es: { m: 'min', h: 'h', d: 'd' },
};

// Toasts after a tap (≤ 200 characters).
export const DONE_TEXT = {
  en: { reboot: 'The router is restarting: the network is back in two to three minutes.' },
  fr: { reboot: 'Le routeur redémarre : le réseau revient dans deux à trois minutes.' },
  de: { reboot: 'Der Router startet neu: Das Netzwerk ist in zwei bis drei Minuten zurück.' },
  es: { reboot: 'El router se está reiniciando: la red vuelve en dos o tres minutos.' },
};

const t = (table, language) => pick(table, language);
export const fit = (value, max) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** "12 min", "2 h", "3 j 4 h". */
export function shortDuration(seconds, language) {
  const units = UNITS[language] ?? UNITS.en;
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) {
    return `${minutes} ${units.m}`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} ${units.h}`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} ${units.d} ${rest} ${units.h}` : `${days} ${units.d}`;
}

function message(text, language, ttl = 300) {
  return {
    ttl_seconds: ttl,
    components: [{ type: 'text', variant: 'body', text: fit(t(text, language), 300) }],
  };
}

const ttlOf = (hub) => Math.max(10, Math.min(3600, Math.round(hub.config.pollIntervalMs / 1000)));

const showReboot = (settings) => settings.show_reboot !== false && settings.show_reboot !== 'false';

// --- router ------------------------------------------------------------------------

async function getRouter(hub, { settings = {}, language = 'en' }) {
  const missing = hub.notConfigured();
  if (missing) {
    return message(missing, language);
  }
  if (hub.snapshot.reachable === false) {
    const kind = hub.snapshot.error?.kind ?? ERROR_KINDS.UNREACHABLE;
    return {
      ttl_seconds: ttlOf(hub),
      components: [
        { type: 'text', variant: 'body', text: fit(pick(ERROR_TEXT[kind], language), 300) },
        {
          type: 'status',
          items: [
            {
              label: fit(hub.router ? hub.routerLabel() : hub.config.host, 40),
              icon: 'alert-triangle',
              value: t(kind === ERROR_KINDS.UNREACHABLE ? TEXT.unreachable : TEXT.error, language),
              color: WIDGET_COLORS.DANGER,
            },
          ],
        },
      ],
    };
  }
  if (!hub.router || hub.snapshot.reachable === null) {
    return message(TEXT.waiting, language, 30);
  }

  const { wan, online } = hub.snapshot;
  const components = [
    {
      type: 'value',
      value: online ?? 0,
      label: t(TEXT.devices, language),
      icon: 'monitor',
      color: WIDGET_COLORS.PRIMARY,
    },
  ];
  const items = [];
  if (wan && wan.connected !== null) {
    items.push({
      label: t(TEXT.internet, language),
      icon: wan.connected ? 'globe' : 'x-circle',
      value: fit(
        wan.connected && wan.ip
          ? `${t(TEXT.connected, language)} · ${wan.ip}`
          : t(wan.connected ? TEXT.connected : TEXT.disconnected, language),
        40,
      ),
      color: wan.connected ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
    });
  }
  if (hub.router.firmware) {
    items.push({
      label: fit(hub.router ? hub.routerLabel() : hub.config.host, 40),
      icon: 'package',
      value: fit(`${t(TEXT.firmware, language)} ${hub.router.firmware}`, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (items.length) {
    components.push({ type: 'status', items });
  }
  if (hub.config.allowCommands && showReboot(settings)) {
    components.push({
      type: 'button',
      label: t(TEXT.reboot, language),
      icon: 'refresh-cw',
      style: 'danger',
      action: { key: ACTIONS.REBOOT, confirm: true },
    });
  }
  return { ttl_seconds: ttlOf(hub), components };
}

async function actRouter(hub, { actionKey }) {
  if (actionKey === ACTIONS.REBOOT) {
    await hub.reboot();
    return {
      message: {
        ...Object.fromEntries(
          Object.entries(DONE_TEXT).map(([language, table]) => [language, table.reboot]),
        ),
      },
    };
  }
  throw new Error(`Unknown action ${actionKey}`);
}

// --- presence ----------------------------------------------------------------------

/** The followed devices, with their Gladys name and their presence. */
export function presenceRows(hub) {
  const now = hub.now();
  return hub
    .createdDevices(DEVICE_TYPES.CLIENT)
    .map((device) => {
      const mac = normalizeMac(parseDeviceId(hub.gladys, device.external_id).id);
      const record = mac ? hub.presence.get(mac) : null;
      return {
        name: device.name || mac || '?',
        present: record?.present ?? null,
        // Away since it was last seen (nothing when never seen since the start).
        since: record?.present === 0 ? (record.lastSeen ?? null) : null,
        now,
      };
    })
    .sort(
      (a, b) =>
        (b.present === 1) - (a.present === 1) ||
        (b.present === 0) - (a.present === 0) ||
        a.name.localeCompare(b.name),
    );
}

async function getPresence(hub, { settings = {}, language = 'en' }) {
  const missing = hub.notConfigured();
  if (missing) {
    return message(missing, language);
  }
  const all = presenceRows(hub);
  if (all.length === 0) {
    return message(TEXT.noClient, language);
  }
  const rows = settings.show === 'present' ? all.filter((row) => row.present === 1) : all;
  const presentCount = all.filter((row) => row.present === 1).length;
  const components = [
    {
      type: 'value',
      value: presentCount,
      unit: `/ ${all.length}`.slice(0, 6),
      label: t(TEXT.present, language),
      icon: 'users',
      color: presentCount ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
    },
  ];
  if (hub.snapshot.reachable === false) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: fit(
        `${t(TEXT.unreachable, language)} · ${hub.router ? hub.routerLabel() : hub.config.host}`,
        80,
      ),
    });
  }
  if (rows.length === 0) {
    components.push({ type: 'text', variant: 'body', text: t(TEXT.nobody, language) });
    return { ttl_seconds: 60, components };
  }
  components.push({
    type: 'status',
    items: rows.slice(0, MAX_ROWS).map((row) => {
      if (row.present === 1) {
        return {
          label: fit(row.name, 40),
          icon: 'user-check',
          value: t(TEXT.isPresent, language),
          color: WIDGET_COLORS.SUCCESS,
        };
      }
      if (row.present === 0) {
        const ago = row.since ? ` · ${shortDuration((row.now - row.since) / 1000, language)}` : '';
        return {
          label: fit(row.name, 40),
          icon: 'user-x',
          value: fit(`${t(TEXT.isAway, language)}${ago}`, 40),
          color: WIDGET_COLORS.NEUTRAL,
        };
      }
      return {
        label: fit(row.name, 40),
        icon: 'help-circle',
        value: t(TEXT.unknown, language),
        color: WIDGET_COLORS.NEUTRAL,
      };
    }),
  });
  const texts = components.filter((component) => component.type === 'text').length;
  if (rows.length > MAX_ROWS && texts < 2) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: `+${rows.length - MAX_ROWS} ${t(TEXT.more, language)}`,
    });
  }
  return { ttl_seconds: 60, components };
}

async function actPresence(_hub, { actionKey }) {
  throw new Error(`Unknown action ${actionKey}`);
}

export const WIDGETS = {
  [WIDGET_KEYS.ROUTER]: { get: getRouter, action: actRouter },
  [WIDGET_KEYS.PRESENCE]: { get: getPresence, action: actPresence },
};
