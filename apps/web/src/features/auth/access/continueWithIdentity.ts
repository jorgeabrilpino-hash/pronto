import { api } from '@/api/endpoints';
import { type Session, sessionStore } from '@/api/session';
import { pendingIdentity } from '@/identity/pending';
import { setWalletKind } from '@/wallet';
import { nextRoute } from '../signIn';

/**
 * Trades a signed-in email or Google identity for a Pronto session and says where to go.
 * Without a joined wallet there is no session yet: the identity waits for the wallet.
 */
export async function continueWithIdentity(
  accessToken: string,
  from: string | null,
): Promise<string> {
  const reply = await api.authExchange(accessToken);
  if (!reply.linked) {
    pendingIdentity.save({ accessToken, email: reply.email });
    return '/conectar-billetera';
  }
  pendingIdentity.clear();
  const session: Session = {
    address: reply.wallet,
    token: reply.token,
    expiresAt: reply.expiresAt,
    company: reply.company,
  };
  // Money still needs the wallet signature: later signatures go to the real wallet.
  setWalletKind('kit');
  sessionStore.set(session);
  return nextRoute(session, from);
}
