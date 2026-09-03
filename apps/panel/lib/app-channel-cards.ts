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

/** How the app reached this installation; the two channels are exclusive. */
export type AppInstallSource = 'github' | 'marketplace';

export interface AppChannelCards {
  /** Repository channel: pending deliveries and publication. */
  showDeploy: boolean;
  /** Catalog channel: the published-version update. */
  showUpdate: boolean;
}

/**
 * RULE-pdc-10: Deploy and Update own opposite channels, so a marketplace app
 * keeps Update and never gains Deploy.
 */
export function resolveAppChannelCards(installSource: AppInstallSource): AppChannelCards {
  return installSource === 'github'
    ? { showDeploy: true, showUpdate: false }
    : { showDeploy: false, showUpdate: true };
}
