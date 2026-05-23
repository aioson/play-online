// BR-RC-03 — App status state machine. Single source of truth for which
// lifecycle actions are valid given the current `apps.status`. Used by
// LifecycleRestart (slice 7) to reject invalid transitions; install /
// uninstall own their own status arcs and don't go through this helper.
//
// Valid transitions per BR-RC-03:
//   installing  → running | error | uninstalling
//   running     → stopped | error | uninstalling
//   stopped     → running | error | uninstalling
//   error       → installing (retry) | uninstalling
//   uninstalling → (hard deleted)
//
// Restart helpers map to transitions like so:
//   start    : { stopped, error }    → running
//   stop     : { running }            → stopped
//   restart  : { running }            → running  (re-warm)

export type AppStatus = 'installing' | 'running' | 'stopped' | 'error' | 'uninstalling';
export type RestartAction = 'start' | 'stop' | 'restart';

const ALLOWED_SOURCES: Record<RestartAction, ReadonlySet<AppStatus>> = {
  start: new Set<AppStatus>(['stopped', 'error']),
  stop: new Set<AppStatus>(['running']),
  restart: new Set<AppStatus>(['running']),
};

export function canTransition(current: AppStatus, action: RestartAction): boolean {
  return ALLOWED_SOURCES[action].has(current);
}

export function allowedSources(action: RestartAction): readonly AppStatus[] {
  return [...ALLOWED_SOURCES[action]];
}
