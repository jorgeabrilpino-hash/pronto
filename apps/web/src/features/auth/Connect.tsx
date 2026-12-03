import { type ReactNode, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { IconBolt, IconWallet } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { pendingIdentity } from '@/identity/pending';
import { isIdentityConfigured } from '@/identity/supabase';
import { setWalletKind } from '@/wallet';
import { AccessNotice } from './access/AccessNotice';
import { useReturnPath } from './access/returnPath';
import { VarialGuide } from './access/VarialGuide';
import { nextRoute, signIn } from './signIn';
import { END_MESSAGES, type EndReason } from './useSessionGuard';

/** Full width, one height: every way in looks like the same kind of choice. */
const LONG = 'h-[52px] w-full';

function Way({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {children}
      <p className="text-sm text-muted">{hint}</p>
    </div>
  );
}

/** Why the app closed the last session, when it did (passed along by the guard). */
function endReason(state: unknown): EndReason | null {
  const notice = (state as { notice?: unknown } | null)?.notice;
  return typeof notice === 'string' && Object.hasOwn(END_MESSAGES, notice)
    ? (notice as EndReason)
    : null;
}

/** Entrar: wallet, email, and the demo account at the end. */
export function Connect() {
  const navigate = useNavigate();
  const session = useSession();
  const from = useReturnPath();
  const { state } = useLocation();
  const ended = endReason(state);
  const [busy, setBusy] = useState(false);
  const [walletError, setWalletError] = useState<unknown>(null);
  const emailReady = isIdentityConfigured();

  if (session) return <Navigate to={nextRoute(session, from)} replace />;

  async function enterWithWallet() {
    setBusy(true);
    setWalletError(null);
    setWalletKind('kit');
    try {
      const signed = await signIn();
      // Signing in with the wallet needs no email: drop one that was still waiting.
      pendingIdentity.clear();
      navigate(nextRoute(signed, from), { replace: true });
    } catch (e) {
      setWalletError(e);
      setBusy(false);
    }
  }

  /** An email screen; an installation without email settings simply does not offer it. */
  const emailWay = (to: string, label: string, hint: string) =>
    emailReady ? (
      <Way hint={hint}>
        <LinkButton to={to} state={{ from }} variant="secondary" className={LONG}>
          {label}
        </LinkButton>
      </Way>
    ) : null;

  return (
    <Screen title="Entrar" back="/">
      {ended ? (
        <p role="status" className="rounded-card border-2 border-ink bg-stellar p-3 text-[15px]">
          {END_MESSAGES[ended]}
        </p>
      ) : null}
      <section aria-label="Con tu billetera" className="rise flex flex-col gap-2">
        <Button
          className={LONG}
          onClick={enterWithWallet}
          loading={busy}
          loadingLabel="Conectando…"
          disabled={busy}
        >
          <IconWallet />
          Continuar con mi billetera
        </Button>
        <p className="text-sm text-muted">
          Elige Varial, xBull, LOBSTR, Rabet, Hana o Albedo (esta no se instala), en Testnet. Firmar
          no mueve dinero. Si tu billetera es nueva, aquí mismo registras tu empresa.
        </p>
        {walletError ? <AccessNotice error={walletError} onAction={enterWithWallet} /> : null}
        <VarialGuide />
      </section>

      <div className="rise flex flex-col gap-4" style={{ animationDelay: '120ms' }}>
        {emailWay('/registrarme', 'Registrarme con correo', 'Después unes tu billetera.')}
        {emailWay('/iniciar-sesion', 'Iniciar sesión', 'Con tu correo y contraseña.')}
      </div>

      <div
        className="rise mt-2 border-t-2 border-dashed border-ink pt-6"
        style={{ animationDelay: '240ms' }}
      >
        <Way hint="Entras de frente, sin datos tuyos. Todo es de ejemplo y ya viene con facturas.">
          <LinkButton to="/demo" variant="secondary" className={LONG}>
            <IconBolt />
            Probar la cuenta demo
          </LinkButton>
        </Way>
      </div>
    </Screen>
  );
}
