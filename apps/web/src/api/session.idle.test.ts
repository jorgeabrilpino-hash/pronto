import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPLIER_ADDRESS } from '@/mocks/addresses';

const SESSION_KEY = 'pronto.session';
const ACTIVE_KEY = 'pronto.lastActive';

const stored = () => ({
  address: SUPPLIER_ADDRESS,
  token: 'token-0123456789',
  expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  company: null,
});

/** The store reads the session when the module loads, so every case imports a fresh copy. */
async function freshSession() {
  vi.resetModules();
  return import('./session');
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a stored session and the idle limit', () => {
  it('is discarded when activity was never noted', async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored()));
    const { sessionStore } = await freshSession();
    expect(sessionStore.get()).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('is discarded when the last activity is older than the limit', async () => {
    const { IDLE_LIMIT_MS } = await freshSession();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored()));
    localStorage.setItem(ACTIVE_KEY, String(Date.now() - IDLE_LIMIT_MS - 1_000));
    const { sessionStore } = await freshSession();
    expect(sessionStore.get()).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('is kept when the last activity is recent', async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored()));
    localStorage.setItem(ACTIVE_KEY, String(Date.now() - 60_000));
    const { sessionStore } = await freshSession();
    expect(sessionStore.get()?.address).toBe(SUPPLIER_ADDRESS);
  });

  it('is discarded when the activity mark is not a number', async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored()));
    localStorage.setItem(ACTIVE_KEY, 'yesterday');
    const { sessionStore } = await freshSession();
    expect(sessionStore.get()).toBeNull();
  });
});

describe('idleTooLong', () => {
  it('is true when nothing was ever noted', async () => {
    const { idleTooLong } = await freshSession();
    expect(idleTooLong()).toBe(true);
  });

  it('is false right after markActive and true once the limit has passed', async () => {
    const { idleTooLong, markActive, IDLE_LIMIT_MS } = await freshSession();
    markActive();
    expect(idleTooLong()).toBe(false);
    expect(idleTooLong(Date.now() + IDLE_LIMIT_MS - 1_000)).toBe(false);
    expect(idleTooLong(Date.now() + IDLE_LIMIT_MS + 1_000)).toBe(true);
  });

  it('is refreshed by storing a session', async () => {
    const { sessionStore, idleTooLong } = await freshSession();
    expect(idleTooLong()).toBe(true);
    sessionStore.set({ ...stored(), company: null });
    expect(idleTooLong()).toBe(false);
  });
});
