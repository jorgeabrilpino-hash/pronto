import { Link } from 'react-router';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconChevron } from '@/components/icons';
import { BalanceAmounts } from '@/features/wallet/BalanceAmounts';
import { CopyAddress } from '@/features/wallet/CopyAddress';
import { useFunds } from '@/features/wallet/useFunds';
import { shortWallet } from '@/lib/format';

/** The black card: tapping the balance opens the wallet; the address copies on its own. */
export function BalanceCard({ address }: { address: string }) {
  const funds = useFunds(address);
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-card border-2 border-ink bg-ink text-card">
        <Link to="/cartera" className="flex flex-col gap-2 rounded-card p-5 pb-4">
          <span className="flex items-center justify-between gap-3">
            <span className="label text-card/80">Saldo disponible</span>
            <IconChevron size={18} />
          </span>
          {funds.data ? <BalanceAmounts funds={funds.data} /> : null}
          {funds.isPending ? (
            <span className="block h-[72px]" aria-busy="true">
              Leyendo tu saldo…
            </span>
          ) : null}
          {funds.isError && !funds.data ? (
            <span className="block">No pudimos leer tu saldo.</span>
          ) : null}
          <span className="sr-only">Ver mi cartera</span>
        </Link>
        <div className="flex items-center justify-between gap-3 border-t-2 border-card/25 px-5 py-3">
          <span className="code text-sm">{shortWallet(address)}</span>
          <CopyAddress address={address} />
        </div>
      </div>
      {funds.isError ? <ErrorNotice error={funds.error} onAction={() => funds.refetch()} /> : null}
    </div>
  );
}
