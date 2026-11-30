'use strict';
// play-desktop-vps-bridge (RULE-pdvb-01) — preloaded into the Auth image
// (`NODE_OPTIONS=--require`). The Auth listens on every interface when it is
// given only a port; on a VPS the platform containers share the host network
// and bind the loopback, so the proxy stays the one listener on the internet.
// A listen that names only a port is bound to LISTEN_HOST. Without LISTEN_HOST
// this does nothing; a listen that names its host or a path is left alone.
const net = require('node:net');

const host = process.env.LISTEN_HOST;
if (host) {
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function listenOnHost(...args) {
    const first = args[0];
    const portOnly = typeof first === 'number' || (typeof first === 'string' && /^[0-9]+$/.test(first));
    if (portOnly && typeof args[1] !== 'string') {
      args.splice(0, 1, Number(first), host);
    } else if (first && typeof first === 'object' && first.port !== undefined && first.host === undefined && first.path === undefined) {
      args[0] = { ...first, host };
    }
    return listen.apply(this, args);
  };
}
