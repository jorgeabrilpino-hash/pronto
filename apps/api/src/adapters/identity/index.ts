import type { Identity, IdentityProvider } from '../../application/ports';

/**
 * Supabase Auth over its REST API with plain fetch: GET /auth/v1/user answers the user behind
 * an access token. Supabase holds the passwords; Google sign-in is not supported. Pronto only
 * reads who the token belongs to.
 *
 * Neither the service key nor the access token is logged or can reach an error: failures are
 * rebuilt from the status alone, because fetch and JSON errors may quote headers or bodies.
 */

export interface SupabaseIdentityConfig {
  /** Project URL, for example https://<ref>.supabase.co */
  url: string;
  serviceKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class IdentityProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'IdentityProviderError';
  }
}

/** Visible ASCII only: a JWT never has anything else, and it keeps header values safe. */
const TOKEN_RE = /^[!-~]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Only email identities are accepted. Google is not supported, and Supabase merges identities
 * by address, so a user that also has Google (or any other provider) could share the account
 * and its wallet with whoever owns that other sign-in. Anything that is not email-only is refused.
 */
function isEmailOnly(metadata: unknown): boolean {
  if (typeof metadata !== 'object' || metadata === null) return false;
  const { providers, provider } = metadata as { providers?: unknown; provider?: unknown };
  if (Array.isArray(providers)) {
    return providers.length > 0 && providers.every((p) => p === 'email');
  }
  return provider === 'email';
}

function toIdentity(body: unknown): Identity | null {
  if (typeof body !== 'object' || body === null) return null;
  const { id, email, app_metadata } = body as {
    id?: unknown;
    email?: unknown;
    app_metadata?: unknown;
  };
  if (!isEmailOnly(app_metadata)) return null;
  if (typeof id !== 'string' || !UUID_RE.test(id)) return null;
  if (typeof email !== 'string' || email.trim() === '') return null;
  return { userId: id, email };
}

export class SupabaseIdentityProvider implements IdentityProvider {
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  /** A real private field, so printing the adapter never shows the key. */
  readonly #serviceKey: string;

  constructor(config: SupabaseIdentityConfig) {
    const url = new URL(config.url);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error('Supabase URL must use https');
    }
    this.endpoint = `${url.origin}/auth/v1/user`;
    this.#serviceKey = config.serviceKey;
    this.fetchFn = config.fetch ?? fetch;
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  async verify(accessToken: string): Promise<Identity | null> {
    if (!TOKEN_RE.test(accessToken)) return null;
    let res: Response;
    try {
      res = await this.fetchFn(this.endpoint, {
        method: 'GET',
        headers: { apikey: this.#serviceKey, authorization: `Bearer ${accessToken}` },
        // A redirect would carry the service key to another address.
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new IdentityProviderError('Identity request failed (network or timeout)', 502);
    }
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) {
      throw new IdentityProviderError(`Identity request failed (${res.status})`, res.status);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new IdentityProviderError('Unexpected identity response', 502);
    }
    return toIdentity(body);
  }
}
