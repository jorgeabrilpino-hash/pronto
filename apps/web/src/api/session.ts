import {
  type Company,
  CompanySchema,
  IsoDateTimeSchema,
  StellarAddressSchema,
} from '@pronto/shared';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

/**
 * The session survives a reload or an app switch: it is kept in sessionStorage until
 * the JWT expires (tradeoff documented in DESIGN.md section 10: a script injected in the
 * page could read it, so the token lives 1 hour and carries no sensitive data).
 * When it expires, the wallet signs again silently (see `features/auth/signIn.ts`).
 */
export interface Session {
  address: string;
  token: string;
  expiresAt: string;
  company: Company | null;
}

const KEY = 'pronto.session';

/** Stored data is untrusted input: anything that does not match is discarded. */
const StoredSessionSchema = z.object({
  address: StellarAddressSchema,
  token: z.string().min(1),
  expiresAt: IsoDateTimeSchema,
  company: CompanySchema.nullable(),
});

/** A session left alone this long is over: coming back later starts from the beginning. */
export const IDLE_LIMIT_MS = 15 * 60_000;
const ACTIVE_KEY = 'pronto.lastActive';

/** Notes that the person is using the app now (outside the session, so it survives restores). */
export function markActive(now: number = Date.now()): void {
  try {
    localStorage.setItem(ACTIVE_KEY, String(now));
  } catch {
    // Storage blocked: the idle limit cannot be tracked, the token's own expiry still applies.
  }
}

/** True when the last sign of activity is older than the idle limit (or was never noted). */
export function idleTooLong(now: number = Date.now()): boolean {
  try {
    const last = Number(localStorage.getItem(ACTIVE_KEY));
    return !Number.isFinite(last) || last <= 0 || now - last > IDLE_LIMIT_MS;
  } catch {
    return false;
  }
}

function load(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = StoredSessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now() || idleTooLong()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function save(s: Session | null): void {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the session just lives in memory.
  }
}

let current: Session | null = load();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export const sessionStore = {
  get: (): Session | null => current,
  set(next: Session | null) {
    current = next;
    save(next);
    if (next) markActive();
    emit();
  },
  setCompany(company: Company | null) {
    if (current) {
      current = { ...current, company };
      save(current);
      emit();
    }
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useSession(): Session | null {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.get);
}

export function useCompany(): Company | null {
  return useSession()?.company ?? null;
}
