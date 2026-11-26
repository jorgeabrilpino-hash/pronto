import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { withToken } from '@/api/client';
import { api } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { type Session, sessionStore, useSession } from '@/api/session';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { pendingIdentity } from '@/identity/pending';
import { setWalletKind } from '@/wallet';
import { nextRoute, proveWallet, releaseWallet } from '../signIn';
import { AccessNotice } from './AccessNotice';
import { useReturnPath } from './returnPath';
import { VarialGuide } from './VarialGuide';

/** Joins the signed-in email to a wallet: connect, sign, link. */
export function LinkWalletPage() {
  const from = useReturnPath();
  const session = useSession();
  const navigate = useNavigate();
  // Read once: the stored copy is cleared while this screen is still showing.
  const [identity] = useState(() => pendingIdentity.load());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (!identity) {
    return session ? (
      <Navigate to={nextRoute(session, from)} replace />
    ) : (
      <Navigate to="/entrar" replace state={{ from }} />
    );
  }

  /** The identity can no longer be joined: the only way on is to enter again. */
  const expired = isApiError(error, 'IDENTITY_INVALID');
  const taken = isApiError(error, 'ACCOUNT_ALREADY_LINKED');
  const final = expired || taken;

  async function join(accessToken: string) {
    setBusy(true);
    setError(null);
    setWalletKind('kit');
    let proven: Session;
    try {
      proven = await proveWallet();
    } catch (e) {
      setError(e);
      setBusy(false);
      return;
    }
    try {
      // The proven token travels with this one request: nothing is stored until the link
      // succeeds, so neither a failure nor a reload leaves half a session.
      await withToken(proven.token, () => api.authLink(accessToken));
    } catch (e) {
      await releaseWallet();
      if (isApiError(e, 'IDENTITY_INVALID') || isApiError(e, 'ACCOUNT_ALREADY_LINKED')) {
        pendingIdentity.clear();
      }
      setError(e);
      setBusy(false);
      return;
    }
    pendingIdentity.clear();
    sessionStore.set(proven);
    navigate(nextRoute(proven, from), { replace: true });
  }

  function leave() {
    pendingIdentity.clear();
    navigate('/entrar', { state: { from } });
  }

  const { accessToken, email } = identity;
  const otherWallet = isApiError(error, 'WALLET_ALREADY_LINKED');

  return (
    <Screen
      title="Unir tu billetera"
      back={leave}
      footer={
        final ? undefined : (
          <>
            <Button onClick={() => join(accessToken)} loading={busy} loadingLabel="Conectando…">
              Conectar y firmar
            </Button>
            <Button variant="text" onClick={leave} disabled={busy}>
              Usar otra forma de entrar
            </Button>
          </>
        )
      }
    >
      <section className="flex flex-col gap-2 rounded-card border-2 border-ink bg-card p-4 shadow-hard">
        <p className="label text-muted">Tu cuenta</p>
        <p className="break-all font-semibold">{email}</p>
        <p className="text-[15px]">
          Para usar Pronto, esta cuenta debe estar unida a una billetera. Conéctala y firma para
          probar que es tuya: no mueve dinero.
        </p>
        <p className="text-sm text-muted">
          Desde entonces este correo abre la cuenta de esa billetera. Mover dinero siempre pide su
          firma.
        </p>
      </section>
      {error ? (
        <AccessNotice
          error={error}
          onAction={
            expired
              ? () => navigate('/entrar', { state: { from } })
              : taken
                ? leave
                : () => join(accessToken)
          }
          actionLabel={taken ? 'Volver a Entrar' : otherWallet ? 'Probar de nuevo' : undefined}
        />
      ) : null}
      {otherWallet ? (
        <p className="text-sm text-muted">Cambia de cuenta en Varial antes de probar de nuevo.</p>
      ) : null}
      <VarialGuide />
    </Screen>
  );
}
