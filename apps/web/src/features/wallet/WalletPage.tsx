import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/api/session';
import { activateUsdc } from '@/chain/funds';
import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconExternal } from '@/components/icons';
import { QrCode } from '@/components/QrCode';
import { Screen } from '@/components/Screen';
import { activeDemoSession } from '@/demo/mode';
import { parseMoney } from '@/lib/money';
import { BalanceAmounts } from './BalanceAmounts';
import { CopyAddress } from './CopyAddress';
import { accountUrl } from './format';
import { SendUsdcSheet } from './SendUsdcSheet';
import { TestUsdcButton } from './TestUsdcButton';
import { fundsKey, useFunds, useWalletBusy, walletTxKey } from './useFunds';

/**
 * Cartera: balances and the account on the explorer. A real account deposits and sends
 * USDC; only the demo account can ask for test money.
 */
export function WalletPage() {
  const session = useSession();
  const address = session?.address ?? '';
  const demo = activeDemoSession(session);
  const qc = useQueryClient();
  const funds = useFunds(address);
  const busy = useWalletBusy(address);
  const [sending, setSending] = useState(false);
  const activate = useMutation({
    mutationKey: walletTxKey(address),
    mutationFn: () => activateUsdc(address),
    onSettled: () => qc.invalidateQueries({ queryKey: fundsKey(address) }),
  });

  const missing = funds.data?.usdc === null;
  const balance = funds.data?.usdc ?? '0';
  const activateButton = (variant: 'primary' | 'secondary') => (
    <Button
      variant={variant}
      onClick={() => activate.mutate()}
      loading={activate.isPending}
      loadingLabel="Activando…"
      disabled={busy}
    >
      Activar USDC
    </Button>
  );

  function footer() {
    if (demo) return <TestUsdcButton address={address} />;
    // One decision per screen: without USDC there is nothing to send yet.
    if (missing) return activateButton('primary');
    return (
      <Button onClick={() => setSending(true)} disabled={parseMoney(balance) === 0n}>
        Enviar USDC
      </Button>
    );
  }

  return (
    <Screen title="Cartera" back="/app" footer={footer()}>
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

      {missing ? (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] text-muted">Activa USDC para que tu cuenta pueda recibirlo.</p>
          {demo ? activateButton('secondary') : null}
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
          {demo ? 'Recibir' : 'Depositar'}
        </h2>
        {demo ? null : (
          <p className="self-start text-[15px] text-muted">
            Envía USDC a esta dirección desde cualquier billetera Stellar en Testnet.
          </p>
        )}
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

      {demo ? null : (
        <SendUsdcSheet
          address={address}
          balance={balance}
          open={sending}
          onClose={() => setSending(false)}
        />
      )}
    </Screen>
  );
}
