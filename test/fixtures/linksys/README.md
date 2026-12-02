# Linksys fixtures

Answers of the JNAP actions the integration uses (`GetDeviceInfo`, `GetWANStatus`,
`GetDevices`, `GetNetworkConnections`), **reconstructed by hand** from the formats
published by the free projects that talk to these routers (the `linksys_smart`
device tracker once in Home Assistant, Apache-2.0, and uvjim/pyvelop, MIT): no
answer was captured on a real router for this repository, and no file of these
projects is copied.

- `ea7500.json`: a Smart Wi-Fi router (EA7500, DHCP), with GetNetworkConnections:
  a phone on 5 GHz, a wired NAS, a laptop with a cable and a Wi-Fi interface
  (on Wi-Fi), a tablet offline, a nameless device on the guest Wi-Fi.
- `velop-whw03.json`: a Velop mesh (two WHW03 nodes, PPPoE) whose firmware has no
  GetNetworkConnections (`connections: null`: `_ErrorUnknownAction`), MACs with
  dashes.

Every address is a documentation one: MACs `00:00:5e:00:53:xx`, IPs `192.0.2.x`
and `198.51.100.x`; serial numbers are invented.
