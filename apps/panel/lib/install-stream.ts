// banco-do-app (AC-bda-07) — where the install log stream picks up. The core
// closes the stream when an attempt fails; after "Tentar de novo" the page
// opens a new one that starts after the last line already on screen, so the
// failure that was just recovered from is not read again as a new one.
//
// A plain module: the terminal (client) builds the URL and the route handler
// reads the position back.

/** The panel's stream of an install session, from the line after `lastSeq`. */
export function installStreamUrl(sessionId: string, lastSeq: number): string {
  const from = Number.isSafeInteger(lastSeq) && lastSeq > 0 ? lastSeq : 0;
  return `/api/install/stream?sessionId=${encodeURIComponent(sessionId)}&lastSeq=${from}`;
}

/**
 * The line the core resumes after. The `Last-Event-ID` the browser sends when
 * it reconnects a stream by itself is newer than the position the stream was
 * opened with, so it wins; anything that is not a sequence number is 0.
 */
export function resumeSeq(lastEventId: string | null, lastSeq: string | null): string {
  for (const value of [lastEventId, lastSeq]) {
    if (value !== null && /^\d{1,15}$/.test(value)) return value;
  }
  return '0';
}
