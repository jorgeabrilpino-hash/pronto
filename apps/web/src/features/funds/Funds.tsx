import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/api/session';
import { activateUsdc } from '@/chain/funds';
import { Button, LinkButton } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconCheck, IconDot } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { activeDemoSession } from '@/demo/mode';
import { formatMoney } from '@/features/wallet/format';
import { TestUsdcButton } from '@/features/wallet/TestUsdcButton';
import { fundsKey, useFunds, useWalletBusy, walletTxKey } from '@/features/wallet/useFunds';

function Row({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <li className="flex min-h-14 items-center justify-between border-b border-line last:border-b-0">
      <span className="font-semibold">{label}</span>
      <span className={`flex items-center gap-1.5 text-[15px] ${ok ? 'text-green' : 'text-muted'}`}>
        {ok ? <IconCheck size={18} /> : <IconDot size={18} />}
        <span className="tabular">{value}</span>
      </span>
    </li>
  );
}

/** View 3: balances and USDC activation. Only the demo account can ask for test money. */
export function Funds() {
  const session = useSession();
  const qc = useQueryClient();
  const address = session?.address ?? '';
  const demo = activeDemoSession(session);
  const funds = useFunds(address);
  const busy = useWalletBusy(address);
  const activate = useMutation({
    mutationKey: walletTxKey(address),
    mutationFn: () => activateUsdc(address),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundsKey(address) }),
  });

  const active = funds.data?.usdc != null;
  return (
    <Screen
      title="Fondos"
      back={false}
      footer={
        active ? (
          <LinkButton to="/app" replace>
            Continuar
          </LinkButton>
        ) : (
          <Button
            onClick={() => activate.mutate()}
            loading={activate.isPending}
            loadingLabel="Activando…"
            disabled={!funds.data || busy}
          >
            Activar USDC
          </Button>
        )
      }
    >
      <h2 className="text-2xl font-bold">{demo ? 'Tus fondos de prueba' : 'Tu cartera'}</h2>
      {funds.isError ? (
        <ErrorNotice error={funds.error} onAction={() => funds.refetch()} />
      ) : (
        <ul className="rounded-card border border-line bg-ivory px-4">
          <Row
            label="USDC"
            ok={active}
            value={
              funds.data?.usdc != null ? `${formatMoney(funds.data.usdc)} USDC` : 'Falta activar'
            }
          />
          <Row
            label="XLM (comisiones)"
            ok={!!funds.data && funds.data.xlm !== '0'}
            value={funds.data ? formatMoney(funds.data.xlm) : '…'}
          />
        </ul>
      )}
      {activate.isError ? (
        <ErrorNotice error={activate.error} onAction={() => activate.mutate()} />
      ) : null}
      {demo ? (
        <TestUsdcButton address={address} variant="secondary" />
      ) : active ? (
        <>
          <p className="text-[15px] text-muted">
            Para recibir USDC, envíalo a tu dirección desde cualquier billetera Stellar en Testnet.
          </p>
          <LinkButton to="/cartera" variant="secondary">
            Depositar USDC
          </LinkButton>
        </>
      ) : null}
    </Screen>
  );
}
