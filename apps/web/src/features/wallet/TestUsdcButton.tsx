import { useMutation, useQueryClient } from '@tanstack/react-query';
import { userMessage } from '@/api/errors';
import { getTestUsdc, TEST_USDC_AMOUNT, TestUsdcError, type TestUsdcFailure } from '@/chain/funds';
import { Button, type ButtonVariant } from '@/components/Button';
import { IconAlert, IconCheck, IconExternal } from '@/components/icons';
import { formatMoney, txUrl } from './format';
import { fundsKey, useWalletBusy, walletTxKey } from './useFunds';

const FAUCET_URL = 'https://faucet.circle.com';

const FAILURES: Record<TestUsdcFailure, string> = {
  not_testnet: 'Esto solo funciona en la red de prueba',
  no_path: 'Ahora no hay cambio de XLM a USDC en la red de prueba',
  too_expensive: 'El cambio está muy caro ahora y no gastamos tu XLM',
  failed: 'La compra no se confirmó. Revisa tu saldo y vuelve a intentarlo',
};

export function testUsdcFailureText(error: unknown): string {
  return error instanceof TestUsdcError ? FAILURES[error.kind] : userMessage(error).message;
}

/**
 * Demo accounts only. Test USDC without leaving the app; the Circle faucet appears only
 * if this fails.
 */
export function TestUsdcButton({
  address,
  variant = 'primary',
}: {
  address: string;
  variant?: ButtonVariant;
}) {
  const qc = useQueryClient();
  const busy = useWalletBusy(address);
  const buy = useMutation({
    mutationKey: walletTxKey(address),
    mutationFn: () => getTestUsdc(address),
    // Also after a failure: an unconfirmed purchase may still have reached the network.
    onSettled: () => qc.invalidateQueries({ queryKey: fundsKey(address) }),
  });

  return (
    <div className="flex flex-col gap-3">
      {buy.isSuccess ? (
        <div role="status" className="flex flex-col gap-1">
          <p className="flex items-center gap-2 font-semibold text-green">
            <IconCheck />
            <span>Llegaron {formatMoney(TEST_USDC_AMOUNT)} USDC de prueba</span>
          </p>
          {buy.data ? (
            <a
              href={txUrl(buy.data)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold underline underline-offset-4"
            >
              Ver la compra en la red
              <IconExternal size={16} />
            </a>
          ) : null}
        </div>
      ) : null}
      {buy.isError ? (
        <div className="flex flex-col gap-3 rounded-card border-2 border-danger bg-card p-4">
          <p role="alert" className="flex items-start gap-2 font-semibold text-danger">
            <IconAlert className="shrink-0" />
            <span>{testUsdcFailureText(buy.error)}</span>
          </p>
          <a
            href={FAUCET_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 self-start text-[15px] font-semibold underline underline-offset-4"
          >
            Pedirlo en el grifo de Circle
            <IconExternal size={16} />
          </a>
        </div>
      ) : null}
      <Button
        variant={variant}
        onClick={() => buy.mutate()}
        loading={buy.isPending}
        loadingLabel="Pidiendo USDC…"
        disabled={busy}
      >
        Pedir USDC de prueba
      </Button>
    </div>
  );
}
