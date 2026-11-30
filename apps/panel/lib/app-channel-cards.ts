// project-deploy-channel (CAP-pdc-project-surface, RULE-pdc-10) — which of the
// two mutually exclusive channel cards an app detail page shows.
//
// This lives in `lib/` and carries no directive on purpose. The app detail page
// is a Server Component and decides the layout before rendering anything, so it
// has to call this during the server render. While the same function was
// exported from `DeployChannelCard.tsx` — a `'use client'` module — every one of
// its exports was a client reference, and calling one from the server threw at
// runtime:
//
//   Attempted to call resolveAppChannelCards() from the server but
//   resolveAppChannelCards is on the client.
//
// The build never saw it: `tsc` and `next build` both pass, because the
// client/server boundary only exists once the built server renders the page.
// Keeping this pure and directive-free is what lets both sides import it.

/**
 * How the app reached this installation; the channels are exclusive.
 * play-desktop-vps-bridge (CAP-pdvb-panel-channel-view): `play` is the "Do
 * Play" channel — its versions come from the Play desktop.
 */
export type AppInstallSource = 'github' | 'marketplace' | 'play';

export interface AppChannelCards {
  /** Repository channel: pending deliveries and publication. */
  showDeploy: boolean;
  /** Catalog channel: the published-version update. */
  showUpdate: boolean;
}

/**
 * RULE-pdc-10: Deploy and Update own opposite channels, so a marketplace app
 * keeps Update and never gains Deploy. AC-pdvb-34: a "Do Play" app has
 * neither — a new version is published from the Play desktop, never here.
 */
export function resolveAppChannelCards(installSource: AppInstallSource): AppChannelCards {
  if (installSource === 'play') return { showDeploy: false, showUpdate: false };
  return installSource === 'github'
    ? { showDeploy: true, showUpdate: false }
    : { showDeploy: false, showUpdate: true };
}

/** The origin badge of an app, by the message key under `apps.origin`. */
export function appOriginKey(installSource: string): 'play' | 'marketplace' | 'github' {
  return installSource === 'play' || installSource === 'github' ? installSource : 'marketplace';
}
