import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/api/session';
import { activateUsdc } from '@/chain/funds';
import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconExternal } from '@/components/icons';
import { QrCode } from '@/components/QrCode';
import { Screen } from '@/components/Screen';
import { BalanceAmounts } from './BalanceAmounts';
import { CopyAddress } from './CopyAddress';
import { accountUrl } from './format';
import { TestUsdcButton } from './TestUsdcButton';
import { fundsKey, useFunds, useWalletBusy, walletTxKey } from './useFunds';

/** Cartera: balances, receive, test funds and the account on the explorer. */
export function WalletPage() {
  const address = useSession()?.address ?? '';
  const qc = useQueryClient();
  const funds = useFunds(address);
  const busy = useWalletBusy(address);
  const activate = useMutation({
    mutationKey: walletTxKey(address),
    mutationFn: () => activateUsdc(address),
    onSettled: () => qc.invalidateQueries({ queryKey: fundsKey(address) }),
  });

  return (
    <Screen title="Cartera" back="/app" footer={<TestUsdcButton address={address} />}>
      <p className="self-start rounded-full border-2 border-ink bg-stellar px-3 py-1 text-sm font-semibold">
        Red de prueba, sin valor real
      </p>

      <section
        aria-label="Saldo"
        className="flex flex-col gap-2 rounded-card border-2 border-ink bg-ink p-5 text-card"
      >
        <h2 className="label text-card/80">Saldo</h2>
        {funds.data ? <BalanceAmounts funds={funds.data} /> : null}
        {funds.isPending ? (
          <p className="h-[72px]" aria-busy="true">
            Leyendo tu saldo…
          </p>
        ) : null}
        {funds.isError && !funds.data ? <p>No pudimos leer tu saldo.</p> : null}
      </section>
      {funds.isError ? <ErrorNotice error={funds.error} onAction={() => funds.refetch()} /> : null}

      {funds.data && funds.data.usdc === null ? (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] text-muted">Activa USDC para que tu cuenta pueda recibirlo.</p>
          <Button
            variant="secondary"
            onClick={() => activate.mutate()}
            loading={activate.isPending}
            loadingLabel="Activando…"
            disabled={busy}
          >
            Activar USDC
          </Button>
        </div>
      ) : null}
      {activate.isError ? (
        <ErrorNotice error={activate.error} onAction={() => activate.mutate()} />
      ) : null}

      <section
        aria-labelledby="recibir"
        className="flex flex-col items-center gap-3 rounded-card border-2 border-ink bg-card p-4"
      >
        <h2 id="recibir" className="self-start text-lg font-bold">
          Recibir
        </h2>
        <QrCode value={address} size={200} label="QR de tu dirección" />
        <p className="code break-all text-center text-sm">{address}</p>
        <CopyAddress address={address} className="w-full" />
      </section>

      <a
        href={accountUrl(address)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-2 self-start text-[15px] font-semibold underline underline-offset-4"
      >
        Ver en el explorador
        <IconExternal size={16} />
      </a>
    </Screen>
  );
}
