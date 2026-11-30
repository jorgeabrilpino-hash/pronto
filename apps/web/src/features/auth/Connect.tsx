import { type ReactNode, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { IconBolt, IconWallet } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { IdentityError } from '@/identity/errors';
import { startGoogle } from '@/identity/google';
import { pendingIdentity } from '@/identity/pending';
import { isIdentityConfigured } from '@/identity/supabase';
import { env } from '@/lib/env';
import { setWalletKind } from '@/wallet';
import { AccessNotice } from './access/AccessNotice';
import { useReturnPath } from './access/returnPath';
import { VarialGuide } from './access/VarialGuide';
import { nextRoute, signIn } from './signIn';

/** Full width, one height: every way in looks like the same kind of choice. */
const LONG = 'h-[52px] w-full';

const UNAVAILABLE = 'No disponible en esta instalación.';

function Way({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {children}
      <p className="text-sm text-muted">{hint}</p>
    </div>
  );
}

/** Entrar: wallet, Google (only when enabled), email, and the demo account at the end. */
export function Connect() {
  const navigate = useNavigate();
  const session = useSession();
  const from = useReturnPath();
  const [busy, setBusy] = useState<'wallet' | 'google' | null>(null);
  const [walletError, setWalletError] = useState<unknown>(null);
  const [googleError, setGoogleError] = useState<unknown>(null);
  const emailReady = isIdentityConfigured();

  if (session) return <Navigate to={nextRoute(session, from)} replace />;

  async function enterWithWallet() {
    setBusy('wallet');
    setWalletError(null);
    setGoogleError(null);
    setWalletKind('kit');
    try {
      const signed = await signIn();
      // Signing in with the wallet needs no email: drop one that was still waiting.
      pendingIdentity.clear();
      navigate(nextRoute(signed, from), { replace: true });
    } catch (e) {
      setWalletError(e);
      setBusy(null);
    }
  }

  async function enterWithGoogle() {
    setBusy('google');
    setGoogleError(null);
    setWalletError(null);
    try {
      await startGoogle(from);
    } catch (e) {
      setGoogleError(e);
    }
    // Also after a redirect: coming back with the browser must not find it still loading.
    setBusy(null);
  }

  const googleOff = googleError instanceof IdentityError && googleError.kind === 'google_off';

  /** An email screen, or a disabled button when this installation cannot offer it. */
  const emailWay = (to: string, label: string, hint: string) => (
    <Way hint={emailReady ? hint : UNAVAILABLE}>
      {emailReady ? (
        <LinkButton to={to} state={{ from }} variant="secondary" className={LONG}>
          {label}
        </LinkButton>
      ) : (
        <Button variant="secondary" className={LONG} disabled>
          {label}
        </Button>
      )}
    </Way>
  );

  return (
    <Screen title="Entrar" back="/">
      <section aria-label="Con tu billetera" className="rise flex flex-col gap-2">
        <Button
          className={LONG}
          onClick={enterWithWallet}
          loading={busy === 'wallet'}
          loadingLabel="Conectando…"
          disabled={busy !== null}
        >
          <IconWallet />
          Continuar con mi billetera
        </Button>
        <p className="text-sm text-muted">
          Varial en tu computadora, en Testnet. Firmar no mueve dinero.
        </p>
        {walletError ? <AccessNotice error={walletError} onAction={enterWithWallet} /> : null}
        <VarialGuide />
      </section>

      <div className="rise flex flex-col gap-4" style={{ animationDelay: '120ms' }}>
        {env.enableGoogle ? (
          <Way hint={emailReady ? 'Después unes tu billetera a esa cuenta.' : UNAVAILABLE}>
            <Button
              variant="secondary"
              className={LONG}
              onClick={enterWithGoogle}
              loading={busy === 'google'}
              loadingLabel="Abriendo Google…"
              disabled={!emailReady || busy !== null}
            >
              Continuar con Google
            </Button>
            {googleError ? (
              <AccessNotice
                error={googleError}
                onAction={googleOff ? undefined : enterWithGoogle}
              />
            ) : null}
          </Way>
        ) : null}
        {emailWay('/registrarme', 'Registrarme con correo', 'Después unes tu billetera.')}
        {emailWay('/iniciar-sesion', 'Iniciar sesión', 'Con tu correo y contraseña.')}
      </div>

      <div
        className="rise mt-2 border-t-2 border-dashed border-ink pt-6"
        style={{ animationDelay: '240ms' }}
      >
        <Way hint="Entras de frente, sin datos. Todo es de ejemplo.">
          <LinkButton to="/demo" variant="secondary" className={LONG}>
            <IconBolt />
            Probar la cuenta demo
          </LinkButton>
        </Way>
      </div>
    </Screen>
  );
}
