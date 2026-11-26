import { z } from 'zod';
import { IdentityError } from './errors';
import { googleAuthorizeUrl, googleEnabled } from './supabase';

/**
 * Google sign-in by full-page redirect. The attempt is noted in sessionStorage before
 * leaving, and a returning token is accepted only if this tab started that attempt.
 * Without that check, a crafted link could carry someone else's token and trick the
 * visitor into joining their wallet to a stranger's account.
 */

const ATTEMPT_KEY = 'pronto.google';
const ATTEMPT_TTL_MS = 10 * 60_000;

const AttemptSchema = z.object({ startedAt: z.number(), from: z.string().nullable() });

/** Leaving the app, behind an object so tests can watch it. */
export const browser = {
  redirect(url: string): void {
    window.location.assign(url);
  },
};

/** Checks the project first: a switched-off provider would answer with an error page. */
export async function startGoogle(from: string | null): Promise<void> {
  if (!(await googleEnabled())) throw new IdentityError('google_off');
  try {
    sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ startedAt: Date.now(), from }));
  } catch {
    // Without storage the return cannot be trusted, so do not start.
    throw new IdentityError('google_failed');
  }
  browser.redirect(googleAuthorizeUrl(`${window.location.origin}/acceso/google`));
}

/** Reads the attempt once and forgets it. */
function takeAttempt(): z.infer<typeof AttemptSchema> | null {
  try {
    const raw = sessionStorage.getItem(ATTEMPT_KEY);
    sessionStorage.removeItem(ATTEMPT_KEY);
    if (!raw) return null;
    const parsed = AttemptSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || Date.now() - parsed.data.startedAt > ATTEMPT_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export interface GoogleReturn {
  /** Null when Google reported an error or the return cannot be trusted. */
  accessToken: string | null;
  /** The page asked for before leaving. Still to be validated as an internal path. */
  from: string | null;
}

/**
 * Call once when the app lands back. The fragment and query are removed from the
 * address bar (and from that history entry) before anything else happens.
 */
export function takeGoogleReturn(): GoogleReturn {
  const { hash, pathname } = window.location;
  window.history.replaceState(window.history.state, '', pathname);
  const attempt = takeAttempt();
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('access_token');
  return {
    accessToken: attempt && token ? token : null,
    from: attempt?.from ?? null,
  };
}
