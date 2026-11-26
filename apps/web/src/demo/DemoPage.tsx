import { Networks } from '@stellar/stellar-sdk';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { sessionStore, useSession } from '@/api/session';
import { TestUsdcError } from '@/chain/funds';
import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconAlert, IconCheck, IconDot, IconSpinner } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { testUsdcFailureText } from '@/features/wallet/TestUsdcButton';
import { env } from '@/lib/env';
import { walletKind } from '@/wallet';
import { ResetDemoSheet } from './ResetDemoSheet';
import {
  activeDemoSession,
  DEMO_STEPS,
  type DemoStepId,
  enterDemo,
  prepareDemo,
  resetDemo,
} from './setup';

function StepList({ step, failed }: { step: DemoStepId | null; failed: boolean }) {
  const at = DEMO_STEPS.findIndex((s) => s.id === step);
  return (
    <ol
      aria-label="Preparando la demo"
      aria-live="polite"
      className="flex flex-col rounded-card border-2 border-ink bg-card px-4"
    >
      {DEMO_STEPS.map(({ id, label }, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <li
            key={id}
            aria-current={now ? 'step' : undefined}
            className={`flex min-h-14 items-center gap-3 border-b border-ink/20 last:border-b-0 ${
              done ? 'text-green' : now ? 'font-semibold' : 'text-muted'
            }`}
          >
            {done ? (
              <IconCheck size={20} />
            ) : now ? (
              failed ? (
                <IconAlert size={20} />
              ) : (
                <IconSpinner size={20} />
              )
            ) : (
              <IconDot size={20} />
            )}
            <span>{label}</span>
            <span className="sr-only">
              {done ? '(listo)' : now ? (failed ? '(falló)' : '(en curso)') : '(pendiente)'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (!(error instanceof TestUsdcError)) {
    return <ErrorNotice error={error} onAction={onRetry} actionLabel="Reintentar" />;
  }
  return (
    <div className="flex flex-col gap-3 rounded-card border-2 border-danger bg-card p-4">
      <p role="alert" className="flex items-start gap-2 font-semibold text-danger">
        <IconAlert className="shrink-0" />
        <span>{testUsdcFailureText(error)}</span>
      </p>
      <Button variant="secondary" onClick={onRetry} className="self-start">
        Reintentar
      </Button>
    </div>
  );
}

/** One tap to try Pronto: no PIN, no RUC, no name. Public route, TESTNET only. */
export function DemoPage() {
  const session = useSession();
  const navigate = useNavigate();
  const testnet = env.networkPassphrase === Networks.TESTNET;
  // It starts on its own, but a real session is never replaced without one tap.
  const [wanted, setWanted] = useState(
    () => sessionStore.get() === null || walletKind() === 'demo',
  );
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<DemoStepId | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);
  const active = activeDemoSession(session);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-runs the setup
  useEffect(() => {
    if (!wanted || !testnet || activeDemoSession(sessionStore.get())) return;
    // A demo session left behind by a restart.
    if (walletKind() === 'demo' && sessionStore.get()) sessionStore.set(null);
    let here = true;
    setError(null);
    prepareDemo((next) => {
      if (here) setStep(next);
    }).then(
      (mine) => {
        // Leaving the page cancels the entry: progress is saved for next time.
        if (!here) return;
        enterDemo(mine);
        navigate('/app', { replace: true });
      },
      (failure: unknown) => {
        if (here) setError(failure);
      },
    );
    return () => {
      here = false;
    };
  }, [wanted, testnet, attempt, navigate]);

  if (testnet && active) {
    return <Navigate to={session?.company ? '/app' : '/registro'} replace />;
  }

  function restart() {
    setConfirming(false);
    resetDemo();
    setStep(null);
    setError(null);
    setAttempt((n) => n + 1);
  }

  return (
    <Screen
      title="Cuenta demo"
      back="/"
      footer={
        testnet && !wanted ? (
          <Button onClick={() => setWanted(true)}>Entrar a la demo</Button>
        ) : undefined
      }
    >
      {!testnet ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-card border-2 border-danger bg-card p-4 font-semibold text-danger"
        >
          <IconAlert className="shrink-0" />
          <span>La demo solo funciona en la red de prueba</span>
        </p>
      ) : (
        <>
          <h2 className="text-2xl font-bold">
            {wanted ? 'Preparando tu demo' : 'Prueba Pronto en un toque'}
          </h2>
          <p className="text-[15px]">
            Es dinero de prueba, sin valor, solo en Testnet. No te pedimos ningún dato.
          </p>
          <p className="text-sm text-muted">
            La clave de la demo se guarda en este navegador. Prepararla tarda alrededor de un
            minuto.
          </p>
          {wanted ? (
            <StepList step={step} failed={error !== null} />
          ) : (
            <p className="rounded-card border-2 border-ink bg-card p-4 text-[15px]">
              Cerraremos la sesión que tienes abierta en este navegador.
            </p>
          )}
          {error !== null ? (
            <>
              <Failure error={error} onRetry={() => setAttempt((n) => n + 1)} />
              <Button variant="text" onClick={() => setConfirming(true)} className="self-start">
                Reiniciar demo
              </Button>
            </>
          ) : null}
          <ResetDemoSheet
            open={confirming}
            onCancel={() => setConfirming(false)}
            onConfirm={restart}
          />
        </>
      )}
    </Screen>
  );
}
