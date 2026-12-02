# Linksys for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that
follows [Linksys](https://www.linksys.com) Smart Wi-Fi routers (EA, WRT and MR
series) and Velop mesh systems over the local network, through JNAP, the local
JSON interface their web page and app use. No Linksys cloud.

> **Developed without the hardware: feedback welcome.** The integration is
> tested against JNAP answers rebuilt from the formats published by free
> projects (an EA7500 with the live connections, a Velop WHW03 mesh without
> them), not against a real router. Please report what works and what does not
> in the [issues](https://github.com/guim31/gladys-linksys/issues).

This project is not affiliated with Linksys. Linksys, Smart Wi-Fi and Velop are
trademarks of their owner.

## Features

- **Presence sensors**: every device the router knows is listed in the
  Discovery tab, one entry per MAC address; each one the user adds becomes a
  presence sensor, present while the router lists a connection for it (Wi-Fi,
  cable, Velop node), with when it was **last seen**, its **IP address** and
  its **Wi-Fi band** (or cable). A configurable **departure delay** avoids
  false departures of phones asleep, and an outage of the router never marks
  anyone away.
- **The router as a device**: **Internet connected** (the WAN status), the
  **WAN IP address**, the **firmware version** and the number of **connected
  devices**.
- **Scene triggers**: _Device arrived_ and _Device left_ (any followed device,
  or one, with its Gladys name), _Internet down_ and _Internet restored_ (with
  the length of the outage).
- **Command, off by default**: when the user ticks _Allow commands_, a scene
  action and a widget button (with confirmation) **reboot** the router. Nothing
  is exposed as a switch.
- **Dashboard widgets**: _Linksys router_ and _Devices at home_.
- **Test the connection** in the Configuration screen.
- Every text in English, French, German and Spanish.

## Requirements

- Gladys Assistant **5.1.0** or later (widgets, scene triggers and actions).
- A Linksys Smart Wi-Fi router or a Velop system, reached on its **local**
  address (the primary node of a Velop), and its local **admin password** (not
  the Linksys cloud account).

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the
   address of this repository: `https://github.com/guim31/gladys-linksys`
   (or install **Linksys** from the catalog once it is listed).
2. In **Configuration**, enter the local address of the router and its admin
   password. Save, then click **Test the connection**.
3. Open the **Discovery** tab and add the router and the phones to follow.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

- **JNAP**: `POST /JNAP/` with `X-JNAP-Action:
http://linksys.com/jnap/<service>/<Action>` and `X-JNAP-Authorization: Basic
base64(admin:<password>)`; the answer is `{ "result": "OK", "output": … }` or
  an error result (`_ErrorUnauthorized`, `_ErrorUnknownAction`…).
- **Reading**: every refresh interval (10 s to 1 min, 30 s by default),
  `devicelist/GetDevices`, `router/GetWANStatus` and, when the firmware has it,
  `networkconnections/GetNetworkConnections` (the live Wi-Fi band);
  `core/GetDeviceInfo` (model, firmware, serial number) at start and every six
  hours. One request per action: recent firmware refuses a `core/Transaction`
  mixing actions with and without the password.
- **Identities**: the router by its serial number, a network device by its MAC
  address.
- **Reboot**: `core/Reboot`, only with _Allow commands_.
- Gladys never polls the devices (`should_poll: false`): the container reads
  the router on its own timer and publishes only the values that change, plus
  a heartbeat. A refused password is tried again every five minutes only.

## Development

```bash
npm install
npm test                 # node --test, against the fake Gladys of the SDK and a fake Linksys
npm run lint
npm run format:check
```

`scripts/fake-router.mjs` serves the fake Linksys of the tests over HTTP (for a
test of the Docker image without a router). The test fixtures are described in
[`test/fixtures/linksys/README.md`](test/fixtures/linksys/README.md).

## Limits

- One router per integration; plain HTTP by default on the local network (the
  admin password travels in every request, as with the web page of the router;
  HTTPS is offered, its certificate is not checked); no per-device traffic, no
  guest Wi-Fi or parental control command. See the Limits section of the user
  guide.

## Credits

- The former Home Assistant
  [`linksys_smart`](https://github.com/home-assistant/core/tree/2022.12.0/homeassistant/components/linksys_smart)
  device tracker (Apache-2.0): presence from the `connections` of
  `GetDevices`, the `userDeviceName` property, older firmware's
  `knownMACAddresses`.
- [uvjim/pyvelop](https://github.com/uvjim/pyvelop) and
  [uvjim/linksys_velop](https://github.com/uvjim/linksys_velop) (MIT): the
  JNAP headers and error results, the device and node formats, the live
  network connections, the transaction caveat and the reboot of the primary
  node.
- Cover: the Linksys logo (2023) from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Linksys_new_logo_2023.svg)
  (public domain, source linksys.com), in white.
- The structure of [guim31/gladys-keenetic](https://github.com/guim31/gladys-keenetic).

## License

[Apache-2.0](LICENSE)
