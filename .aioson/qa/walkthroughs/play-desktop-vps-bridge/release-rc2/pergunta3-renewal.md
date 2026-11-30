# Pergunta 3 — issue and renewal behind Cloudflare's orange cloud (2026-11-30)

Setup: `online.aioson.com` A → 200.234.218.14, Cloudflare proxy on, SSL mode
Full (strict), Always Use HTTPS on. Install: v0.1.0-rc.2 (real-vps 8/8).

## Issue

- `PUT /apps/agenda-yarn/domain online.aioson.com` → 200; origin answered
  `200 0` (valid chain, no -k) 10 s later.
- Caddy log: `"challenge_type":"http-01"` — the only challenge that can pass a
  proxied hostname: Cloudflare lets `/.well-known/acme-challenge/` through to
  the origin over HTTP despite Always Use HTTPS (TLS-ALPN-01 cannot, the edge
  terminates TLS).
- Certificate: issuer Let's Encrypt YE1, serial
  05512AEFCD17DE6FF53BF1D6091543277DF5, notBefore Nov 30 17:10:26 2026 GMT.
- Visitor: `https://online.aioson.com/api/health` through Cloudflare → `200 0`;
  `http://` → `301 https://online.aioson.com/api/health`.

## Renewal (forced)

Caddy has no "renew now"; the renewal window was widened instead:

1. `PATCH /config/apps/tls/automation` with `renewal_window_ratio: 0.9999`,
   `renew_interval: 20s` (admin socket, host side).
2. The tls cache keeps the options of its first config, so `docker restart
   aioson-proxy` (it runs `caddy run --resume`, the routes came back).
3. Caddy log, 18:14:30 UTC: `certificate is in configured renewal window` →
   `renewing certificate` → `got renewal info` (ARI) → `certificate renewed
   successfully` in 5.2 s.
4. New certificate: serial 057941ECE4D34E3FC29D7843E1216BACFE97, notBefore
   Nov 30 17:16:01 2026 GMT; served by the origin (`openssl s_client`), edge
   `200 0`, origin `200 0`.
5. Policy restored to `{"policies":[{"issuers":[{"module":"acme"}]}]}` and the
   proxy restarted again; the route `play-online-agenda-yarn-…` survived both
   restarts.

Verdict: behind the orange cloud with Always Use HTTPS, the VPS issues and
renews its own certificate unattended over HTTP-01. No Cloudflare setting
beyond Full (strict) is needed.
