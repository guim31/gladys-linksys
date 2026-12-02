# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-02

### Added

- Linksys Smart Wi-Fi routers and Velop mesh systems over the local JNAP
  interface, with the admin password.
- Presence sensors: every device the router knows can be added from the
  Discovery tab, present while the router lists it connected, with a departure
  delay, its last seen time, IP address and Wi-Fi band (or cable).
- The router as a device: Internet connected, WAN IP address, firmware version,
  connected devices.
- Scene triggers: Device arrived, Device left, Internet down, Internet restored.
- Scene action and widget button to reboot the router, only when "Allow
  commands" is ticked.
- Dashboard widgets: Linksys router and Devices at home.
- "Test the connection" in the Configuration screen.
- Every text in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-linksys/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-linksys/releases/tag/v1.0.0
