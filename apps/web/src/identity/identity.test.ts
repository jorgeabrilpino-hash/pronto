import { HttpResponse, http } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/mocks/server';
import { IDENTITY_MESSAGES, IdentityError } from './errors';
import { browser, startGoogle, takeGoogleReturn } from './google';
import { pendingIdentity } from './pending';
import { googleEnabled, isIdentityConfigured, logIn, signUp } from './supabase';

const config = vi.hoisted(() => ({ url: '', key: '' }));

vi.mock('@/lib/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/env')>();
  return {
    env: {
      ...original.env,
      get supabaseUrl() {
        return config.url;
      },
      get supabasePublishableKey() {
        return config.key;
      },
    },
  };
});

const SUPABASE = 'http://supabase.test';
const TOKEN = 'identity-token-0123456789-abcdef';
const SECRET = 'correct-horse-battery';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  config.url = SUPABASE;
  config.key = 'test-publishable-key';
  sessionStorage.clear();
  localStorage.clear();
  pendingIdentity.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
afterAll(() => server.close());

function stored(): string {
  return JSON.stringify([{ ...sessionStorage }, { ...localStorage }]);
}

describe('email and password against Supabase Auth', () => {
  it('signs up with the publishable key and returns only the access token', async () => {
    let seen: { key: string | null; body: unknown } | null = null;
    server.use(
      http.post(`${SUPABASE}/auth/v1/signup`, async ({ request }) => {
        seen = { key: request.headers.get('apikey'), body: await request.json() };
        return HttpResponse.json({ access_token: TOKEN, user: { id: 'u1' } });
      }),
    );
    await expect(signUp('ana@taller.pe', SECRET)).resolves.toBe(TOKEN);
    expect(seen).toEqual({
      key: 'test-publishable-key',
      body: { email: 'ana@taller.pe', password: SECRET },
    });
    expect(stored()).not.toContain(SECRET);
    expect(stored()).not.toContain(TOKEN);
  });

  it('logs in with the password grant', async () => {
    let grant: string | null = null;
    server.use(
      http.post(`${SUPABASE}/auth/v1/token`, ({ request }) => {
        grant = new URL(request.url).searchParams.get('grant_type');
        return HttpResponse.json({ access_token: TOKEN });
      }),
    );
    await expect(logIn('ana@taller.pe', SECRET)).resolves.toBe(TOKEN);
    expect(grant).toBe('password');
    expect(stored()).not.toContain(SECRET);
  });

  it('asks to confirm the email when no token comes back', async () => {
    server.use(http.post(`${SUPABASE}/auth/v1/signup`, () => HttpResponse.json({ id: 'u1' })));
    await expect(signUp('ana@taller.pe', SECRET)).rejects.toMatchObject({ kind: 'confirm_email' });
  });

  it.each([
    [422, { code: 422, error_code: 'user_already_exists' }, 'email_taken'],
    [422, { error_code: 'email_exists' }, 'email_taken'],
    [400, { error_code: 'invalid_credentials' }, 'credentials'],
    [400, { error: 'invalid_grant' }, 'credentials'],
    [422, { error_code: 'weak_password' }, 'weak_password'],
    [400, { error_code: 'email_address_invalid' }, 'invalid_email'],
    [429, { error_code: 'over_request_rate_limit' }, 'rate_limited'],
    [429, {}, 'rate_limited'],
    [400, { error_code: 'email_not_confirmed' }, 'confirm_email'],
    [422, { error_code: 'signup_disabled' }, 'signup_disabled'],
    [500, { error_code: 'unexpected_failure' }, 'unknown'],
  ] as const)('turns a %i %j reply into "%s" without echoing it', async (status, body, kind) => {
    server.use(
      http.post(`${SUPABASE}/auth/v1/signup`, () =>
        HttpResponse.json({ ...body, msg: 'RAW SERVER TEXT' }, { status }),
      ),
    );
    const error = await signUp('ana@taller.pe', SECRET).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IdentityError);
    expect(error).toMatchObject({ kind });
    expect(String(error)).not.toContain('RAW SERVER TEXT');
    expect(IDENTITY_MESSAGES[kind].message).not.toContain('RAW SERVER TEXT');
  });

  it('reports a request that never arrives as a network problem', async () => {
    server.use(http.post(`${SUPABASE}/auth/v1/token`, () => HttpResponse.error()));
    await expect(logIn('ana@taller.pe', SECRET)).rejects.toMatchObject({ kind: 'network' });
  });

  it('is unavailable, and calls nothing, when this installation has no settings', async () => {
    config.url = '';
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(isIdentityConfigured()).toBe(false);
    await expect(signUp('ana@taller.pe', SECRET)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Google', () => {
  const settings = (google: boolean) =>
    http.get(`${SUPABASE}/auth/v1/settings`, () => HttpResponse.json({ external: { google } }));

  it('reads whether the project has it switched on', async () => {
    server.use(settings(false));
    await expect(googleEnabled()).resolves.toBe(false);
    server.use(settings(true));
    await expect(googleEnabled()).resolves.toBe(true);
  });

  it('never leaves the app while Google is switched off', async () => {
    server.use(settings(false));
    const redirect = vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    await expect(startGoogle('/facturas')).rejects.toMatchObject({ kind: 'google_off' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('redirects to the authorize endpoint and comes back to /acceso/google', async () => {
    server.use(settings(true));
    const redirect = vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    await startGoogle(null);
    const url = new URL(String(redirect.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe(`${SUPABASE}/auth/v1/authorize`);
    expect(url.searchParams.get('provider')).toBe('google');
    expect(url.searchParams.get('redirect_to')).toBe(`${window.location.origin}/acceso/google`);
  });

  async function startedHere(from: string | null) {
    server.use(settings(true));
    vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    await startGoogle(from);
  }

  it('reads the token and removes the fragment from the address bar at once', async () => {
    await startedHere('/facturas?estado=sent');
    window.history.replaceState(
      null,
      '',
      `/acceso/google#access_token=${TOKEN}&refresh_token=r&token_type=bearer`,
    );
    expect(takeGoogleReturn()).toEqual({ accessToken: TOKEN, from: '/facturas?estado=sent' });
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/acceso/google');
    expect(stored()).not.toContain(TOKEN);
  });

  it('refuses a token on a return this tab never started (crafted link)', () => {
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    expect(takeGoogleReturn()).toEqual({ accessToken: null, from: null });
    expect(window.location.hash).toBe('');
  });

  it('accepts one return per attempt', async () => {
    await startedHere(null);
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    takeGoogleReturn();
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    expect(takeGoogleReturn().accessToken).toBeNull();
  });

  it('refuses an attempt older than ten minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T10:00:00Z'));
    await startedHere(null);
    vi.setSystemTime(new Date('2026-11-26T10:11:00Z'));
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    expect(takeGoogleReturn().accessToken).toBeNull();
  });

  it('cleans an error reply from both the fragment and the query', async () => {
    await startedHere(null);
    window.history.replaceState(
      null,
      '',
      '/acceso/google?error=access_denied#error=access_denied&error_description=RAW',
    );
    expect(takeGoogleReturn().accessToken).toBeNull();
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('');
  });
});

describe('the identity waiting for a wallet', () => {
  it('survives a reload in sessionStorage and is cleared afterwards', () => {
    pendingIdentity.save({ accessToken: TOKEN, email: 'ana@taller.pe' });
    expect(pendingIdentity.load()).toEqual({ accessToken: TOKEN, email: 'ana@taller.pe' });
    expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN);
    pendingIdentity.clear();
    expect(pendingIdentity.load()).toBeNull();
    expect(stored()).not.toContain(TOKEN);
  });

  it('discards anything that does not look like an identity', () => {
    sessionStorage.setItem('pronto.identity', '{"accessToken":5}');
    expect(pendingIdentity.load()).toBeNull();
    sessionStorage.setItem('pronto.identity', 'not json');
    expect(pendingIdentity.load()).toBeNull();
  });
});
