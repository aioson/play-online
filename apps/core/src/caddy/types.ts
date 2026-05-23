// Caddy admin API route shape. Kept open (`[key: string]: unknown`) because
// Caddy accepts a growing set of handler/matcher modules and we round-trip the
// full JSON via @id semantics. Tighter typing lives in `route-builder.ts`
// (slice 15) where we construct routes for our specific reverse-proxy use case.

export interface CaddyRouteMatch {
  host?: string[];
  path?: string[];
  [key: string]: unknown;
}

export interface CaddyRouteHandler {
  handler: string;
  [key: string]: unknown;
}

export interface CaddyRoute {
  /** Stable id assigned by us; used to mutate/read the route via /id/<@id>. */
  '@id': string;
  match?: CaddyRouteMatch[];
  handle: CaddyRouteHandler[];
  terminal?: boolean;
  [key: string]: unknown;
}
