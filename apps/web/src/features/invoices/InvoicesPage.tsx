import type { Invoice, Role } from '@pronto/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { Field } from '@/components/Field';
import { IconDoc } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { FilterPills } from '@/features/activity/FilterPills';
import { profileOf } from '@/features/shell/centralAction';
import { formatInvoiceRef } from '@/lib/format';
import { InvoiceRow } from './InvoiceRow';
import { needsAction } from './status';
import { useInvoices } from './useInvoices';

const TABS: Array<{ role: Role; slug: string; label: string }> = [
  { role: 'supplier', slug: 'cobrar', label: 'Por cobrar' },
  { role: 'buyer', slug: 'pagar', label: 'Por pagar' },
];

type Filter = 'all' | 'pending' | 'closed';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'pending', label: 'Pendientes' },
  { id: 'closed', label: 'Cerradas' },
];

/** Closed: nothing else is going to happen with the money. */
const CLOSED: ReadonlyArray<Invoice['displayStatus']> = ['collected', 'cancelled', 'rejected'];

function inFilter(inv: Invoice, filter: Filter): boolean {
  if (filter === 'all') return true;
  return CLOSED.includes(inv.displayStatus) === (filter === 'closed');
}

/** Lower case without accents, so "grafica" finds "Gráfica". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

function matches(inv: Invoice, role: Role, query: string): boolean {
  const needle = fold(query);
  const other = role === 'supplier' ? inv.buyer : inv.supplier;
  // The number is searchable both as shown (padded) and as typed on the document.
  return [
    other.legalName,
    formatInvoiceRef(inv.series, inv.number),
    `${inv.series}-${inv.number}`,
  ].some((text) => fold(text).includes(needle));
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <span className="sr-only">Cargando facturas</span>
      {[0, 1, 2].map((n) => (
        <div key={n} className="hatch-light h-[72px] rounded-card border-2 border-ink bg-card" />
      ))}
    </div>
  );
}

/** An empty supplier list starts with an invoice; a buyer's starts by sharing the code. */
function NoInvoices({ role }: { role: Role }) {
  const supplier = role === 'supplier';
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <IconDoc size={32} />
      <p className="text-muted">
        {supplier ? 'Aún no tienes facturas por cobrar.' : 'Aún no tienes facturas por pagar.'}
      </p>
      <LinkButton variant="secondary" to={supplier ? '/facturas/nueva' : '/mi-codigo'}>
        {supplier ? 'Nueva factura' : 'Compartir mi código'}
      </LinkButton>
    </div>
  );
}

function InvoiceList({ list, role }: { list: Invoice[]; role: Role }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const shown = list.filter((i) => inFilter(i, filter) && matches(i, role, query));

  return (
    <>
      <Field
        label="Buscar"
        type="search"
        placeholder="Empresa o número de factura"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <FilterPills label="Filtrar facturas" options={FILTERS} value={filter} onChange={setFilter} />
      {shown.length > 0 ? (
        <ul className="flex flex-col">
          {shown.map((i) => (
            <InvoiceRow key={i.id} inv={i} role={role} highlight={needsAction(i, role)} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <IconDoc size={32} />
          <p className="text-muted">No hay facturas que coincidan.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
          >
            Ver todas
          </Button>
        </div>
      )}
    </>
  );
}

/** Root tab: every invoice of one side, with filters and search. */
export function InvoicesPage() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const profile = profileOf(session?.company);
  const asked: Role = params.get('tab') === 'pagar' ? 'buyer' : 'supplier';
  const role: Role = profile === 'both' ? asked : profile;
  const current = useInvoices(role);

  return (
    <Screen title="Facturas" back={false}>
      {profile === 'both' ? (
        <div role="tablist" aria-label="Facturas" className="flex gap-2">
          {TABS.map((t) => (
            <button
              key={t.slug}
              type="button"
              role="tab"
              aria-selected={t.role === role}
              onClick={() => setParams({ tab: t.slug }, { replace: true })}
              className={`min-h-11 flex-1 rounded-full border-2 border-ink px-4 text-[15px] font-semibold ${
                t.role === role ? 'bg-ink text-card' : 'bg-card text-ink active:bg-pressed'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}

      {current.isPending ? <Skeleton /> : null}
      {current.isError ? (
        <ErrorNotice error={current.error} onAction={() => current.refetch()} />
      ) : null}

      {current.data ? (
        current.data.length === 0 ? (
          <NoInvoices role={role} />
        ) : (
          <InvoiceList list={current.data} role={role} />
        )
      ) : null}
    </Screen>
  );
}
