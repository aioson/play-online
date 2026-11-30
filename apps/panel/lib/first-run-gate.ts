// play-desktop-vps-bridge (RULE-pdvb-02, RULE-pdvb-19, AC-pdvb-13) — the
// first-run screen exists only on a manual install without a delivery code.
// An install bound to the account by a code (every install driven by the Play
// desktop) writes `PLAY_FIRSTRUN=off` before the panel starts, and from then on
// `/firstrun` is a 404 and its action refuses: no window where whoever reaches
// the loopback first becomes the owner.

export function firstRunEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PLAY_FIRSTRUN !== 'off';
}
