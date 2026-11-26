import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { userMessage } from '@/api/errors';
import {
  assertCanReceive,
  checkSend,
  SendError,
  type SendFailure,
  type SendProblem,
  sendUsdc,
} from '@/chain/send';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { IconAlert, IconCheck, IconExternal } from '@/components/icons';
import { Sheet } from '@/components/Sheet';
import { formatAmount } from '@/lib/money';
import { txUrl } from './format';
import { fundsKey, useWalletBusy, walletTxKey } from './useFunds';

const PROBLEMS: Record<SendProblem, string> = {
  bad_address: 'Esa dirección no es válida. Empieza con G y tiene 56 caracteres.',
  self: 'No puedes enviarte a ti mismo',
  bad_amount: 'Escribe un importe con hasta 7 decimales',
  zero: 'El importe debe ser mayor que cero',
  over_balance: 'No te alcanza el saldo',
};

const FAILURES: Record<Exclude<SendFailure, 'unknown'>, string> = {
  not_testnet: 'Esto solo funciona en la red de prueba',
  invalid: 'Revisa los datos del envío',
  no_account: 'Esa cuenta no existe en Testnet',
  no_trustline: 'Esa cuenta aún no tiene USDC activado. Pide a su dueño que lo active.',
  needs_memo: 'Esa cuenta exige un memo y desde aquí no podemos enviarle',
  over_balance: 'No te alcanza el saldo',
  no_fee: 'No tienes XLM suficiente para la comisión',
  rejected: 'La red rechazó el envío. No se movió dinero.',
};

/** Failures that are about the destination are shown on its field. */
const DESTINATION_FAILURES: SendFailure[] = ['no_account', 'no_trustline', 'needs_memo'];

function failureText(error: unknown): string {
  return error instanceof SendError && error.kind !== 'unknown'
    ? FAILURES[error.kind]
    : userMessage(error).message;
}

const isUnknown = (error: unknown) => error instanceof SendError && error.kind === 'unknown';

function Alert({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 font-semibold text-danger">
      <IconAlert className="shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function TxLink({ hash }: { hash: string }) {
  return (
    <a
      href={txUrl(hash)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-2 self-start text-[15px] font-semibold underline underline-offset-4"
    >
      Ver el envío en el explorador
      <IconExternal size={16} />
    </a>
  );
}

interface Payment {
  to: string;
  amount: string;
}

/**
 * A withdrawal in two steps: fill in, then confirm the amount and the whole destination.
 * It stays mounted while closed, so an unknown result is not forgotten.
 */
export function SendUsdcSheet({
  address,
  balance,
  open,
  onClose,
}: {
  address: string;
  /** USDC available, as a decimal string. */
  balance: string;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const busy = useWalletBusy(address);
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [problems, setProblems] = useState<{ destination?: string; amount?: string }>({});
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [review, setReview] = useState<Payment | null>(null);
  /** Set before the first render of "sending": a double tap never submits twice. */
  const inFlight = useRef(false);

  const send = useMutation({
    mutationKey: walletTxKey(address),
    mutationFn: (payment: Payment) => sendUsdc({ from: address, ...payment }),
    onSettled: () => {
      inFlight.current = false;
      // Also after a failure: an unknown result may have reached the network.
      return qc.invalidateQueries({ queryKey: fundsKey(address) });
    },
  });
  const unknown = isUnknown(send.error);

  function reset() {
    send.reset();
    setDestination('');
    setAmount('');
    setProblems({});
    setCheckError(null);
    setReview(null);
  }

  function close() {
    if (send.isSuccess) reset();
    else if (!unknown) {
      send.reset();
      setReview(null);
    }
    onClose();
  }

  async function toReview(event: FormEvent) {
    event.preventDefault();
    setCheckError(null);
    const checked = checkSend({ from: address, destination, amount, balance });
    if (!checked.ok) {
      setProblems({
        ...(checked.destination ? { destination: PROBLEMS[checked.destination] } : {}),
        ...(checked.amount ? { amount: PROBLEMS[checked.amount] } : {}),
      });
      return;
    }
    setProblems({});
    setChecking(true);
    try {
      await assertCanReceive(checked.destination);
      setReview({ to: checked.destination, amount: checked.amount });
    } catch (error) {
      if (error instanceof SendError && DESTINATION_FAILURES.includes(error.kind)) {
        setProblems({ destination: failureText(error) });
      } else setCheckError(failureText(error));
    } finally {
      setChecking(false);
    }
  }

  function confirm() {
    if (!review || inFlight.current || busy) return;
    inFlight.current = true;
    send.mutate(review);
  }

  function body() {
    if (send.isSuccess && review) {
      return (
        <>
          <p role="status" className="flex items-center gap-2 font-semibold text-green">
            <IconCheck />
            <span>Enviaste {formatAmount(review.amount)} USDC</span>
          </p>
          {send.data ? <TxLink hash={send.data} /> : null}
          <Button onClick={close}>Cerrar</Button>
        </>
      );
    }
    if (unknown) {
      const hash = (send.error as SendError).txHash;
      return (
        <>
          <Alert>
            No sabemos si el envío llegó. Revísalo en el explorador antes de reintentar. Si pasan 3
            minutos y no aparece, no se envió.
          </Alert>
          {hash ? <TxLink hash={hash} /> : null}
          <Button onClick={close}>Cerrar</Button>
          <Button variant="text" onClick={reset}>
            Ya revisé el explorador
          </Button>
        </>
      );
    }
    if (review) {
      return (
        <>
          <dl className="flex flex-col gap-3 rounded-card border-2 border-ink bg-paper p-4">
            <div>
              <dt className="label text-muted">Vas a enviar</dt>
              <dd className="tabular display break-all text-[28px]">
                {formatAmount(review.amount)} USDC
              </dd>
            </div>
            <div>
              <dt className="label text-muted">A esta dirección</dt>
              <dd className="code break-all text-sm">{review.to}</dd>
            </div>
          </dl>
          <p className="text-[15px] text-muted">Un envío en la red no se puede deshacer.</p>
          {send.isError ? <Alert>{failureText(send.error)}</Alert> : null}
          <Button
            onClick={confirm}
            loading={send.isPending}
            loadingLabel="Enviando…"
            disabled={busy}
          >
            Confirmar y enviar
          </Button>
          {send.isPending ? null : (
            <Button
              variant="text"
              onClick={() => {
                send.reset();
                setReview(null);
              }}
            >
              Corregir
            </Button>
          )}
        </>
      );
    }
    return (
      <form onSubmit={toReview} noValidate className="flex flex-col gap-4">
        <Field
          label="Dirección de destino"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="G…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          mono
          error={problems.destination}
        />
        <Field
          label="Importe"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          mono
          suffix="USDC"
          hint={`Disponible: ${formatAmount(balance)} USDC`}
          error={problems.amount}
        />
        {checkError ? <Alert>{checkError}</Alert> : null}
        <Button type="submit" loading={checking} loadingLabel="Revisando…">
          Revisar envío
        </Button>
      </form>
    );
  }

  return (
    // Locked while the payment is in flight.
    <Sheet open={open} title="Enviar USDC" onClose={send.isPending ? undefined : close}>
      {body()}
    </Sheet>
  );
}
