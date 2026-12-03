import { type Session, sessionStore } from '@/api/session';
import { setWalletKind, walletKind } from '@/wallet';
import { forgetDemoKeys, loadDemoKeys } from '@/wallet/demo';
import { clearProgress } from './progress';

/**
 * True only when the signed-in account really is the demo one. The stored wallet kind
 * alone is not enough: test-money controls must never reach a real account.
 */
export function activeDemoSession(session: Session | null): boolean {
  if (session === null || walletKind() !== 'demo') return false;
  const keys = loadDemoKeys();
  return keys?.me.publicKey() === session.address || keys?.partner.publicKey() === session.address;
}

export function enterDemo(session: Session): void {
  setWalletKind('demo');
  sessionStore.set(session);
}

/** The next start uses new accounts. The old ones are simply abandoned. */
export function resetDemo(): void {
  forgetDemoKeys();
  clearProgress();
}
