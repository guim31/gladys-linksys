# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **Secrets**: the admin password of the router, kept in the configuration of
  the integration in Gladys (a `secret` field). It is never written to `/data`
  nor to the logs. JNAP has no login challenge: the password travels in the
  `X-JNAP-Authorization` header of every request (`Basic`, base64 of
  `admin:<password>`), as with the web page of the router.
- **`/data`**: nothing is stored.
- **Network**: requests to the JNAP interface of the router at the address of
  the configuration only, plain HTTP by default (port 80), HTTPS when the
  address starts with `https://` (the self-signed certificate of the router is
  not checked). No cloud, no other host. On plain HTTP, the password and the
  readings (device names, addresses) travel unencrypted on the local network.
- **Commands**: off by default. When allowed, the only command is the reboot
  of the router (`core/Reboot`).

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the routers and the firmware the integration talks to.
