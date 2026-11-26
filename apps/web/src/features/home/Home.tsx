import type { Role } from '@pronto/shared';
import { useSearchParams } from 'react-router';
import { useSession } from '@/api/session';
import { ErrorNotice } from '@/components/ErrorNotice';
import { Screen } from '@/components/Screen';
import { activeDemoSession } from '@/demo/mode';
import { useInvoices } from '@/features/invoices/useInvoices';
import { canBuy, canSupply, profileOf } from '@/features/shell/centralAction';
import { buildMovements } from '@/lib/movements';
import { BalanceCard } from './BalanceCard';
import { Pending, pendingItems } from './Pending';
import { QuickActions } from './QuickActions';
import { RecentMovements } from './RecentMovements';
import { Summary } from './Summary';

const LATEST = 5;

function Skeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      <span className="sr-only">Cargando tus facturas…</span>
      {[0, 1, 2].map((n) => (
        <div key={n} className="hatch-light h-[72px] rounded-card border-2 border-ink/30" />
      ))}
    </div>
  );
}

/** Start of a wallet app: balance, actions, what is pending and the latest movements. */
export function Home() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const profile = profileOf(session?.company);
  const supplier = useInvoices('supplier');
  const buyer = useInvoices('buyer');

  // Only the sides this company profile has.
  const sides = [
    ...(canSupply(profile) ? [{ role: 'supplier' as Role, query: supplier }] : []),
    ...(canBuy(profile) ? [{ role: 'buyer' as Role, query: buyer }] : []),
  ];
  const failed = sides.filter((s) => s.query.isError);
  const ready = sides.every((s) => s.query.data);

  const asked: Role = params.get('tab') === 'pagar' ? 'buyer' : 'supplier';
  const summaryRole: Role = profile === 'both' ? asked : profile;
  const listOf = (role: Role) =>
    sides.find((s) => s.role === role) ? ((role === 'buyer' ? buyer : supplier).data ?? []) : [];

  return (
    <Screen title={session?.company?.legalName ?? 'Pronto'} back={false}>
      {activeDemoSession(session) ? (
        <p className="self-start rounded-full border-2 border-ink bg-stellar px-3 py-1 text-sm font-semibold">
          Cuenta demo · dinero de prueba
        </p>
      ) : null}
      <BalanceCard address={session?.address ?? ''} />
      <QuickActions profile={profile} />

      {failed[0] ? (
        <ErrorNotice
          error={failed[0].query.error}
          onAction={() => {
            for (const s of failed) void s.query.refetch();
          }}
        />
      ) : null}
      {!ready && failed.length === 0 ? <Skeleton /> : null}

      {ready ? (
        <>
          <Pending
            items={pendingItems(sides.map((s) => ({ role: s.role, list: listOf(s.role) })))}
          />
          <RecentMovements
            movements={buildMovements(listOf('supplier'), listOf('buyer')).slice(0, LATEST)}
          />
          <Summary
            role={summaryRole}
            list={listOf(summaryRole)}
            onSwitch={
              profile === 'both' ? (slug) => setParams({ tab: slug }, { replace: true }) : undefined
            }
          />
        </>
      ) : null}
    </Screen>
  );
}
