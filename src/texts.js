// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the report of the configuration action, the
// errors of the commands. Four languages, the four of the Gladys interface;
// German says "du", Spanish "usted". test/i18n.test.js checks every table.
// Product and protocol names (Linksys, Velop, JNAP) stay as is.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './linksys/errors.js';

/**
 * An error whose message is the four-language object: Gladys shows what a
 * handler throws in red, in the user's language, and what it returns in green.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  noHost: {
    en: 'Enter the address of your Linksys router in the configuration.',
    fr: "Saisissez l'adresse de votre routeur Linksys dans la configuration.",
    de: 'Gib die Adresse deines Linksys-Routers in der Konfiguration ein.',
    es: 'Introduzca la dirección de su router Linksys en la configuración.',
  },
  invalidHost: {
    en: 'Address not understood, e.g. 192.168.1.1 or https://192.168.1.1',
    fr: 'Adresse incomprise, ex. 192.168.1.1 ou https://192.168.1.1',
    de: 'Adresse nicht verstanden, z. B. 192.168.1.1 oder https://192.168.1.1',
    es: 'Dirección no válida, p. ej. 192.168.1.1 o https://192.168.1.1',
  },
  noPassword: {
    en: 'Enter the admin password of the router in the configuration.',
    fr: "Saisissez le mot de passe d'administration du routeur dans la configuration.",
    de: 'Gib das Admin-Passwort des Routers in der Konfiguration ein.',
    es: 'Introduzca la contraseña de administración del router en la configuración.',
  },
  connecting: {
    en: 'Connecting to the router…',
    fr: 'Connexion au routeur…',
    de: 'Verbindung zum Router…',
    es: 'Conectando con el router…',
  },
};

// One per error kind (src/linksys/errors.js): status, widget and report.
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'The router does not answer at this address.',
    fr: 'Le routeur ne répond pas à cette adresse.',
    de: 'Der Router antwortet unter dieser Adresse nicht.',
    es: 'El router no responde en esta dirección.',
  },
  [ERROR_KINDS.NOT_LINKSYS]: {
    en: 'No Linksys JNAP interface at this address.',
    fr: "Pas d'interface Linksys JNAP à cette adresse.",
    de: 'Keine Linksys-JNAP-Schnittstelle unter dieser Adresse.',
    es: 'No hay interfaz Linksys JNAP en esta dirección.',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'Admin password refused by the router.',
    fr: "Mot de passe d'administration refusé par le routeur.",
    de: 'Admin-Passwort vom Router abgelehnt.',
    es: 'Contraseña de administración rechazada por el router.',
  },
  [ERROR_KINDS.UNSUPPORTED]: {
    en: 'This firmware does not offer the JNAP action needed.',
    fr: "Ce firmware n'offre pas l'action JNAP nécessaire.",
    de: 'Diese Firmware bietet die nötige JNAP-Aktion nicht.',
    es: 'Este firmware no ofrece la acción JNAP necesaria.',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'The router answered with an error, see the logs.',
    fr: 'Le routeur a répondu par une erreur, voir les logs.',
    de: 'Der Router hat mit einem Fehler geantwortet, siehe Protokolle.',
    es: 'El router ha respondido con un error, vea los registros.',
  },
};

// Report of "Test the connection", one line per topic.
export const REPORT_TEXT = {
  en: {
    connected: (name, firmware) => `Connected to ${name} (firmware ${firmware}).`,
    internetOn: (ip) => `Internet: connected, WAN address ${ip}.`,
    internetOff: (status) => `Internet: not connected (${status}).`,
    internetUnknown: 'Internet: status not readable.',
    clients: (online, known) => `Devices: ${online} connected now, ${known} known to the router.`,
    linksOn: 'Wi-Fi bands: read from the live connections.',
    linksOff: 'Wi-Fi bands: from the device list only (older firmware).',
    commandsOn: 'Commands enabled.',
    commandsOff: 'Commands disabled (read only).',
  },
  fr: {
    connected: (name, firmware) => `Connecté à ${name} (firmware ${firmware}).`,
    internetOn: (ip) => `Internet : connecté, adresse WAN ${ip}.`,
    internetOff: (status) => `Internet : non connecté (${status}).`,
    internetUnknown: 'Internet : état illisible.',
    clients: (online, known) =>
      `Appareils : ${online} connectés en ce moment, ${known} connus du routeur.`,
    linksOn: 'Bandes Wi-Fi : lues sur les connexions en cours.',
    linksOff: 'Bandes Wi-Fi : tirées de la seule liste des appareils (firmware ancien).',
    commandsOn: 'Commandes activées.',
    commandsOff: 'Commandes désactivées (lecture seule).',
  },
  de: {
    connected: (name, firmware) => `Verbunden mit ${name} (Firmware ${firmware}).`,
    internetOn: (ip) => `Internet: verbunden, WAN-Adresse ${ip}.`,
    internetOff: (status) => `Internet: nicht verbunden (${status}).`,
    internetUnknown: 'Internet: Status nicht lesbar.',
    clients: (online, known) => `Geräte: ${online} gerade verbunden, ${known} dem Router bekannt.`,
    linksOn: 'WLAN-Bänder: aus den laufenden Verbindungen gelesen.',
    linksOff: 'WLAN-Bänder: nur aus der Geräteliste (ältere Firmware).',
    commandsOn: 'Befehle aktiviert.',
    commandsOff: 'Befehle deaktiviert (nur lesen).',
  },
  es: {
    connected: (name, firmware) => `Conectado a ${name} (firmware ${firmware}).`,
    internetOn: (ip) => `Internet: conectado, dirección WAN ${ip}.`,
    internetOff: (status) => `Internet: no conectado (${status}).`,
    internetUnknown: 'Internet: estado no legible.',
    clients: (online, known) =>
      `Dispositivos: ${online} conectados ahora, ${known} conocidos por el router.`,
    linksOn: 'Bandas Wi-Fi: leídas de las conexiones en curso.',
    linksOff: 'Bandas Wi-Fi: solo de la lista de dispositivos (firmware antiguo).',
    commandsOn: 'Órdenes activadas.',
    commandsOff: 'Órdenes desactivadas (solo lectura).',
  },
};

// Errors of the commands (scene actions and widget buttons), shown in Gladys.
export const ACTION_TEXT = {
  disabled: {
    en: 'Commands are disabled: tick "Allow commands" in the configuration.',
    fr: 'Les commandes sont désactivées : cochez « Autoriser les commandes » dans la configuration.',
    de: 'Befehle sind deaktiviert: Aktiviere „Befehle erlauben“ in der Konfiguration.',
    es: 'Las órdenes están desactivadas: marque «Permitir órdenes» en la configuración.',
  },
};

export const LANGUAGE_FALLBACK = 'en';

export const pick = (table, language) => table?.[language] ?? table?.[LANGUAGE_FALLBACK] ?? '';
