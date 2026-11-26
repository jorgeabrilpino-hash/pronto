import { z } from 'zod';
import { env } from '@/lib/env';
import { IdentityError, type IdentityErrorKind } from './errors';

/**
 * Supabase Auth over plain fetch. Only the access token is used: it is traded for a
 * Pronto session (or joined to a wallet) and then dropped. The password goes into the
 * request body and nowhere else.
 */

export function isIdentityConfigured(): boolean {
  return env.supabaseUrl !== '' && env.supabasePublishableKey !== '';
}

function authUrl(path: string): string {
  return `${env.supabaseUrl.replace(/\/+$/, '')}/auth/v1${path}`;
}

const KINDS: Record<string, IdentityErrorKind> = {
  user_already_exists: 'email_taken',
  email_exists: 'email_taken',
  invalid_credentials: 'credentials',
  invalid_grant: 'credentials',
  weak_password: 'weak_password',
  email_address_invalid: 'invalid_email',
  validation_failed: 'invalid_email',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  email_not_confirmed: 'confirm_email',
  signup_disabled: 'signup_disabled',
  email_provider_disabled: 'signup_disabled',
};

/** Server replies are untrusted input: only a known code is read from them. */
const ErrorReplySchema = z.object({
  error_code: z.string().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
});

function kindOf(status: number, body: unknown): IdentityErrorKind {
  if (status === 429) return 'rate_limited';
  const parsed = ErrorReplySchema.safeParse(body);
  const code = parsed.success ? (parsed.data.error_code ?? parsed.data.error) : undefined;
  return (code !== undefined ? KINDS[code] : undefined) ?? 'unknown';
}

async function call(path: string, body?: Record<string, string>): Promise<unknown> {
  if (!isIdentityConfigured()) throw new IdentityError('unavailable');
  const headers: Record<string, string> = { apikey: env.supabasePublishableKey };
  if (body) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(authUrl(path), {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : null,
    });
  } catch {
    throw new IdentityError('network');
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new IdentityError(kindOf(res.status, json));
  return json;
}

const SessionReplySchema = z.object({ access_token: z.string().min(1) });

/** The project auto-confirms, so signing up already returns a token. */
export async function signUp(email: string, password: string): Promise<string> {
  const reply = SessionReplySchema.safeParse(await call('/signup', { email, password }));
  if (!reply.success) throw new IdentityError('confirm_email');
  return reply.data.access_token;
}

export async function logIn(email: string, password: string): Promise<string> {
  const reply = SessionReplySchema.safeParse(
    await call('/token?grant_type=password', { email, password }),
  );
  if (!reply.success) throw new IdentityError('unknown');
  return reply.data.access_token;
}

const SettingsSchema = z.object({ external: z.object({ google: z.boolean() }) });

export async function googleEnabled(): Promise<boolean> {
  const reply = SettingsSchema.safeParse(await call('/settings'));
  if (!reply.success) throw new IdentityError('unknown');
  return reply.data.external.google;
}

export function googleAuthorizeUrl(redirectTo: string): string {
  const query = new URLSearchParams({ provider: 'google', redirect_to: redirectTo });
  return `${authUrl('/authorize')}?${query}`;
}
