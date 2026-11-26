import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/Button';
import { signOut } from '@/features/auth/signIn';
import { setWalletKind } from '@/wallet';
import { resetDemo } from './mode';
import { ResetDemoSheet } from './ResetDemoSheet';

/** Perfil, demo account only: start over or leave. */
export function DemoControls() {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  return (
    <section aria-label="Demo" className="flex flex-col gap-3">
      <p className="rounded-card border-2 border-ink bg-card p-4 text-[15px]">
        Cuenta demo: dinero de prueba, sin valor. Su clave se guarda en este navegador.
      </p>
      <Button variant="secondary" onClick={() => setConfirming(true)}>
        Reiniciar demo
      </Button>
      <Button
        variant="secondary"
        onClick={async () => {
          await signOut();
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
