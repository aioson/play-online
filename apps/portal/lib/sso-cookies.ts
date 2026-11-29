// The portal's own cookies, on its host only. The legacy names were written with
// Domain=.<apex>, so the browser also sent them to every installed app.
export const PORTAL_TOKEN_COOKIE = 'aioson_portal_token';
export const PORTAL_REFRESH_COOKIE = 'aioson_portal_refresh';
export const LEGACY_SSO_COOKIES = ['aioson_sso_token', 'aioson_sso_refresh'] as const;
