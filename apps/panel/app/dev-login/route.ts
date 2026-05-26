import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { getSessionOptions, type PanelSessionData } from '../../lib/session.js';

// DEV ONLY — Route Handler that sets iron-session cookie and redirects to /apps.
export async function GET() {
  const cookieStore = await cookies();
  const session = await getIronSession<PanelSessionData>(cookieStore, getSessionOptions());
  session.sessionId = 'dev-session-local-00000000000000000000';
  await session.save();
  return NextResponse.redirect(new URL('/apps', 'http://localhost:3003'));
}
