import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { proveWallet, signOut } from '@/features/auth/signIn';
import { setWalletKind } from '@/wallet';
import { demoSide, setDemoSide } from '@/wallet/demo';
import { enterDemo, resetDemo } from './mode';
import { ResetDemoSheet } from './ResetDemoSheet';

/** Perfil, demo account only: start over or leave. */
export function DemoControls() {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<unknown>(null);

  /** Signs in as the demo's other company, so both sides of an offer can be seen. */
  async function switchSide() {
    setSwitching(true);
    setSwitchError(null);
    const before = demoSide();
    setDemoSide(before === 'me' ? 'partner' : 'me');
    try {
      enterDemo(await proveWallet());
      navigate('/app', { replace: true });
    } catch (e) {
      setDemoSide(before);
      setSwitchError(e);
    } finally {
      setSwitching(false);
    }
  }

  return (
    <section aria-label="Demo" className="flex flex-col gap-3">
      <p className="rounded-card border-2 border-ink bg-card p-4 text-[15px]">
        Cuenta demo: dinero de prueba, sin valor. Su clave se guarda en este navegador.
      </p>
      <Button
        variant="secondary"
        loading={switching}
        onClick={switchSide}
        loadingLabel="Cambiando…"
      >
        {demoSide() === 'me' ? 'Ver como la otra empresa' : 'Volver a mi empresa'}
      </Button>
      <p className="text-sm text-muted">
        La demo trae dos cuentas de prueba. Cambia de una a otra para ver los dos lados: quien
        ofrece pagar y quien cobra.
      </p>
      {switchError ? <ErrorNotice error={switchError} onAction={switchSide} /> : null}
      <Button variant="secondary" onClick={() => setConfirming(true)}>
        Reiniciar demo
      </Button>
      <Button
        variant="secondary"
        onClick={async () => {
          await signOut();
          setDemoSide('me');
          setWalletKind('kit');
          navigate('/', { replace: true });
        }}
      >
        Salir de la demo
      </Button>
      <ResetDemoSheet
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          resetDemo();
          // The demo page drops the old session and starts again.
          navigate('/demo', { replace: true });
        }}
      />
    </section>
  );
}
