import { api } from '@/api/endpoints';
import { type Session, sessionStore } from '@/api/session';
import { assertChallenge } from '@/chain/challenge';
import { pendingIdentity } from '@/identity/pending';
import { env } from '@/lib/env';
import { wallet } from '@/wallet';
import { setDemoSide } from '@/wallet/demo';
import { safeReturnPath } from './access/returnPath';

/** Wallet connect and signed challenge: returns the session without storing it. */
export async function proveWallet(): Promise<Session> {
  const address = await wallet.connect();
  try {
    const challenge = await api.challenge(address);
    if (!env.useMocks) assertChallenge(challenge.challengeXdr, challenge.nonce, address);
    const signed = await wallet.sign(challenge.challengeXdr, address);
    const res = await api.verify(address, signed);
    return { address, token: res.token, expiresAt: res.expiresAt, company: res.company };
  } catch (e) {
    // A failed sign-in never leaves the wallet unlocked or connected.
    await releaseWallet();
    throw e;
  }
}

/** Proves the wallet and keeps the session (in sessionStorage until it expires). */
export async function signIn(): Promise<Session> {
  const session = await proveWallet();
  sessionStore.set(session);
  return session;
}

/** Disconnects after a failed step, without hiding the error that caused it. */
export async function releaseWallet(): Promise<void> {
  await wallet.disconnect().catch(() => undefined);
}

export async function signOut(): Promise<void> {
  pendingIdentity.clear();
  sessionStore.set(null);
  // A demo left on its second company must start on its own account next time.
  setDemoSide('me');
  await wallet.disconnect();
}

/**
 * Where a signed-in visitor goes next: registration for a wallet without a company,
 * otherwise the page that was asked for (internal paths only) or the app.
 */
export function nextRoute(session: Session, from?: string | null): string {
  if (!session.company) return '/registro';
  return safeReturnPath(from) ?? '/app';
}
