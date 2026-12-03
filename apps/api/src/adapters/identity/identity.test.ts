// Supabase Auth identity adapter. Unit tests only, with a fake fetch: nothing leaves the process.
import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { IdentityProviderError, SupabaseIdentityProvider } from './index';

const URL_BASE = 'https://ref.supabase.co';
const SERVICE_KEY = 'service-role-secret-key';
const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'ana@example.com';

function fakeFetch(handler: (init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return handler(init ?? {});
  }) as typeof fetch;
  return { fn, calls };
}

function provider(fn: typeof fetch, extra: { url?: string; timeoutMs?: number } = {}) {
  return new SupabaseIdentityProvider({
    url: URL_BASE,
    serviceKey: SERVICE_KEY,
    fetch: fn,
    ...extra,
  });
}

/** The thrown error, rendered with every property and cause, as a log would print it. */
async function failure(p: Promise<unknown>): Promise<{ error: unknown; printed: string }> {
  try {
    await p;
  } catch (error) {
    return { error, printed: inspect(error, { depth: 10, showHidden: true }) };
  }
  throw new Error('expected a failure');
}

function expectNoSecrets(printed: string) {
  expect(printed).not.toContain(SERVICE_KEY);
  expect(printed).not.toContain(ACCESS_TOKEN);
}

describe('SupabaseIdentityProvider', () => {
  it('asks GET /auth/v1/user with the service key as apikey and the user token as bearer', async () => {
    const f = fakeFetch(() =>
      Response.json({
        id: USER_ID,
        email: EMAIL,
        role: 'authenticated',
        app_metadata: { provider: 'email', providers: ['email'] },
      }),
    );
    expect(await provider(f.fn, { url: `${URL_BASE}/some/path` }).verify(ACCESS_TOKEN)).toEqual({
      userId: USER_ID,
      email: EMAIL,
    });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]?.url).toBe(`${URL_BASE}/auth/v1/user`);
    const init = f.calls[0]?.init;
    expect(init?.method).toBe('GET');
    expect(init?.headers).toEqual({
      apikey: SERVICE_KEY,
      authorization: `Bearer ${ACCESS_TOKEN}`,
    });
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['only Google', { provider: 'google', providers: ['google'] }],
    ['email and Google', { providers: ['email', 'google'] }],
    ['Google, another provider and email', { providers: ['google', 'github', 'email'] }],
    ['an unknown provider', { providers: ['github'] }],
    ['an unknown single provider', { provider: 'github' }],
    ['an empty providers list', { providers: [] }],
    ['a providers value that is not a list', { providers: 'email,google' }],
    [
      'a providers value that is not a list, with provider google',
      { providers: 'email', provider: 'google' },
    ],
    ['no provider information', {}],
    ['no metadata at all', undefined],
    ['metadata that is not an object', 'email'],
  ])('refuses an identity with %s', async (_label, metadata) => {
    const body = { id: USER_ID, email: EMAIL, app_metadata: metadata };
    const f = fakeFetch(() => Response.json(body));
    expect(await provider(f.fn).verify(ACCESS_TOKEN)).toBeNull();
  });

  it.each([
    ['only email', { providers: ['email'] }],
    ['email listed twice', { providers: ['email', 'email'] }],
    ['no providers list but provider email', { provider: 'email' }],
    [
      'a providers value that is not a list, with provider email',
      { providers: 'x', provider: 'email' },
    ],
  ])('accepts an identity with %s', async (_label, metadata) => {
    const body = { id: USER_ID, email: EMAIL, app_metadata: metadata };
    const f = fakeFetch(() => Response.json(body));
    expect(await provider(f.fn).verify(ACCESS_TOKEN)).toEqual({ userId: USER_ID, email: EMAIL });
  });

  it.each([401, 403])('a %i answer is an invalid identity (null)', async (status) => {
    const f = fakeFetch(() => Response.json({ msg: 'invalid JWT' }, { status }));
    expect(await provider(f.fn).verify(ACCESS_TOKEN)).toBeNull();
  });

  it.each([400, 404, 429, 500, 503])(
    'a %i answer is an error without keys, tokens or the answer body',
    async (status) => {
      const f = fakeFetch(() => new Response(`${SERVICE_KEY} ${ACCESS_TOKEN}`, { status }));
      const { error, printed } = await failure(provider(f.fn).verify(ACCESS_TOKEN));
      expect(error).toBeInstanceOf(IdentityProviderError);
      expect((error as IdentityProviderError).status).toBe(status);
      expectNoSecrets(printed);
    },
  );

  it('a network error is wrapped and drops the original message and cause', async () => {
    const f = fakeFetch(() => {
      throw new TypeError(`bad header Bearer ${ACCESS_TOKEN} apikey ${SERVICE_KEY}`);
    });
    const { error, printed } = await failure(provider(f.fn).verify(ACCESS_TOKEN));
    expect(error).toBeInstanceOf(IdentityProviderError);
    expect((error as IdentityProviderError).cause).toBeUndefined();
    expectNoSecrets(printed);
  });

  it('gives up after the timeout', async () => {
    const f = fakeFetch(
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    await expect(provider(f.fn, { timeoutMs: 5 }).verify(ACCESS_TOKEN)).rejects.toBeInstanceOf(
      IdentityProviderError,
    );
  });

  it('a 200 that is not JSON is an error without its text', async () => {
    const f = fakeFetch(() => new Response(`<html>${ACCESS_TOKEN}</html>`, { status: 200 }));
    const { error, printed } = await failure(provider(f.fn).verify(ACCESS_TOKEN));
    expect(error).toBeInstanceOf(IdentityProviderError);
    expectNoSecrets(printed);
  });

  it.each([
    ['no email', { id: USER_ID }],
    ['an empty email', { id: USER_ID, email: '' }],
    ['a blank email', { id: USER_ID, email: '   ' }],
    ['a non text email', { id: USER_ID, email: 7 }],
    ['no id', { email: EMAIL }],
    ['an empty id', { id: '', email: EMAIL }],
    ['an id that is not a uuid', { id: 'abc', email: EMAIL }],
    ['a null body', null],
  ])('rejects a user with %s', async (_label, body) => {
    const f = fakeFetch(() => Response.json(body));
    expect(await provider(f.fn).verify(ACCESS_TOKEN)).toBeNull();
  });

  it.each([
    ['an empty token', ''],
    ['a line break', `${ACCESS_TOKEN}\r\nx-evil: 1`],
    ['a space', 'abc def ghijklmnopqrstuvwxyz'],
    ['a non ASCII character', `${ACCESS_TOKEN}ñ`],
  ])('never sends a token with %s', async (_label, token) => {
    const f = fakeFetch(() => Response.json({ id: USER_ID, email: EMAIL }));
    expect(await provider(f.fn).verify(token)).toBeNull();
    expect(f.calls).toHaveLength(0);
  });

  it('never logs anything', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const f = fakeFetch(() => new Response('x', { status: 500 }));
    await failure(provider(f.fn).verify(ACCESS_TOKEN));
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it('requires https except on localhost', () => {
    const f = fakeFetch(() => Response.json({}));
    expect(() => provider(f.fn, { url: 'http://ref.supabase.co' })).toThrow('https');
    expect(() => provider(f.fn, { url: 'http://localhost:54321' })).not.toThrow();
    expect(() => provider(f.fn, { url: 'http://127.0.0.1:54321' })).not.toThrow();
  });
});
