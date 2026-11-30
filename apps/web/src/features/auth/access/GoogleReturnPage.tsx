import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { LinkButton } from '@/components/Button';
import { IconSpinner } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { IdentityError } from '@/identity/errors';
import { takeGoogleReturn } from '@/identity/google';
import { env } from '@/lib/env';
import { AccessNotice } from './AccessNotice';
import { continueWithIdentity } from './continueWithIdentity';
import { safeReturnPath } from './returnPath';

/** With Google switched off: clean the address bar, ignore what arrived and go to Entrar. */
function GoogleSwitchedOff() {
  const navigate = useNavigate();
  useEffect(() => {
    // Strips the fragment and query and forgets any attempt. The token is never used.
    takeGoogleReturn();
    navigate('/entrar', { replace: true });
  }, [navigate]);
  return null;
}

export function GoogleReturnPage() {
  return env.enableGoogle ? <GoogleReturn /> : <GoogleSwitchedOff />;
}

/** Where Google sends the person back: read the token, clean the address bar, move on. */
function GoogleReturn() {
  const navigate = useNavigate();
  const [from, setFrom] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  // Memory only: kept for a retry until the exchange succeeds.
  const token = useRef<string | null>(null);
  const started = useRef(false);

  const proceed = useCallback(
    async (destination: string | null) => {
      const accessToken = token.current;
      if (!accessToken) {
        setError(new IdentityError('google_failed'));
        return;
      }
      setError(null);
      try {
        const to = await continueWithIdentity(accessToken, destination);
        token.current = null;
        navigate(to, { replace: true, state: { from: destination } });
      } catch (e) {
        if (isApiError(e, 'IDENTITY_INVALID')) token.current = null;
        setError(e);
      }
    },
    [navigate],
  );

  useEffect(() => {
    // The fragment can be read only once, also when React runs effects twice.
    if (started.current) return;
    started.current = true;
    const back = takeGoogleReturn();
    const destination = safeReturnPath(back.from);
    token.current = back.accessToken;
    setFrom(destination);
    void proceed(destination);
  }, [proceed]);

  const final = error instanceof IdentityError || isApiError(error, 'IDENTITY_INVALID');

  return (
    <Screen title="Google" back={false}>
      {error ? (
        <>
          <AccessNotice
            error={error}
            onAction={
              final
                ? () => navigate('/entrar', { replace: true, state: { from } })
                : () => proceed(from)
            }
            actionLabel={final ? 'Volver a Entrar' : undefined}
          />
          {final ? null : (
            <LinkButton to="/entrar" state={{ from }} variant="text">
              Volver a Entrar
            </LinkButton>
          )}
        </>
      ) : (
        <p role="status" className="flex items-center gap-2 font-semibold">
          <IconSpinner />
          Entrando con Google…
        </p>
      )}
    </Screen>
  );
}
