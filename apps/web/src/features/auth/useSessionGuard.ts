import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { idleTooLong, markActive, sessionStore, useSession } from '@/api/session';
import { watchWallet } from '@/wallet';
import { signOut } from './signIn';

/** Why a session was closed by the app; Entrar says it in one sentence. */
export type EndReason = 'idle' | 'wallet_changed' | 'wallet_disconnected';

export const END_MESSAGES: Record<EndReason, string> = {
  idle: 'Cerramos tu sesión por inactividad. Entra de nuevo.',
  wallet_changed: 'Tu billetera cambió de cuenta. Entra de nuevo con la cuenta que quieras usar.',
  wallet_disconnected: 'Tu billetera se desconectó. Entra de nuevo.',
};

/**
 * Keeps the signed-in session honest: it ends after 15 minutes without use, and when the
 * wallet holds another account or was disconnected. Mounted once, inside the signed-in frame.
 */
export function useSessionGuard(): void {
  const address = useSession()?.address ?? null;
  const navigate = useNavigate();

  useEffect(() => {
    if (!address) return;
    let ended = false;
    const end = async (reason: EndReason) => {
      if (ended) return;
      // Already signed out by the person (or replaced): a late wallet event is not news.
      if (sessionStore.get()?.address !== address) return;
      ended = true;
      await signOut().catch(() => undefined);
      navigate('/entrar', { replace: true, state: { notice: reason } });
    };

    let lastMark = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastMark < 15_000) return;
      lastMark = now;
      markActive(now);
    };
    touch();
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });

    const checkIdle = () => {
      if (document.visibilityState === 'visible' && idleTooLong()) void end('idle');
    };
    const timer = setInterval(checkIdle, 30_000);
    document.addEventListener('visibilitychange', checkIdle);

    const stopWatching = watchWallet((next) => {
      if (next === null) void end('wallet_disconnected');
      else if (next !== address) void end('wallet_changed');
    });

    return () => {
      for (const e of events) window.removeEventListener(e, touch);
      document.removeEventListener('visibilitychange', checkIdle);
      clearInterval(timer);
      stopWatching();
    };
  }, [address, navigate]);
}
