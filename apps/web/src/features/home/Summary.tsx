import type { Invoice, Role } from '@pronto/shared';
import { Link } from 'react-router';
import { detailPath } from '@/features/invoices/status';
import { formatMoney } from '@/features/wallet/format';
import { formatDate, formatInvoiceRef } from '@/lib/format';
import { parseMoney } from '@/lib/money';

const SHOWN = 3;

const COPY = {
  supplier: {
    slug: 'cobrar',
    open: 'Por cobrar',
    done: 'Cobradas',
    list: 'Facturas cobradas',
    empty: 'Aún no cobras ninguna factura',
  },
  buyer: {
    slug: 'pagar',
    open: 'Por pagar',
    done: 'Pagadas',
    list: 'Pagos recientes',
    empty: 'Aún no hay pagos',
  },
} satisfies Record<Role, Record<string, string>>;

const ROLES: Role[] = ['supplier', 'buyer'];

const sum = (amounts: string[]) => amounts.reduce((total, a) => total + parseMoney(a), 0n);

/** Still open: everything not yet collected, rejected or cancelled. */
const isOpen = (i: Invoice) => !['collected', 'cancelled', 'rejected'].includes(i.displayStatus);

const paidAt = (i: Invoice) => i.offer?.acceptedAt ?? i.offer?.createdAt ?? i.createdAt;
/** What changed hands: the net of the accepted offer. */
const paidAmount = (i: Invoice) => i.offer?.netAmount ?? i.faceAmount;

function Figure({ label, amount, count }: { label: string; amount: bigint; count: number }) {
  return (
    <>
      <span className="label text-muted">{label}</span>
      <span className="tabular text-lg font-bold">
        {formatMoney(amount)} <span className="text-xs font-semibold">USDC</span>
      </span>
      <span className="tabular text-sm text-muted">
        {count === 1 ? '1 factura' : `${count} facturas`}
      </span>
    </>
  );
}

/**
 * Short balance of one side: a supplier sees what is left to collect and what was collected;
 * a buyer, what is left to pay and the recent payments.
 */
export function Summary({
  role,
  list,
  onSwitch,
}: {
  role: Role;
  list: Invoice[];
  /** Present only with both profiles: shows the segmented selector. */
  onSwitch?: ((slug: string) => void) | undefined;
}) {
  const copy = COPY[role];
  const open = list.filter(isOpen);
  const done = list
    .filter((i) => i.displayStatus === 'collected')
    .sort((a, b) => Date.parse(paidAt(b)) - Date.parse(paidAt(a)));

  return (
    <section aria-labelledby="resumen" className="flex flex-col gap-3">
      <h2 id="resumen" className="text-lg font-bold">
        Resumen
      </h2>
      {onSwitch ? (
        <div role="tablist" aria-label="Lado del resumen" className="flex gap-2">
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={r === role}
              onClick={() => onSwitch(COPY[r].slug)}
              className={`min-h-11 flex-1 rounded-full border-2 border-ink px-4 text-[15px] font-semibold ${
                r === role ? 'bg-ink text-card' : 'bg-card text-ink'
              }`}
            >
              {COPY[r].open}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Link
          to={`/facturas?tab=${copy.slug}`}
          className="flex flex-col rounded-card border-2 border-ink bg-card p-3 active:bg-pressed"
        >
          <Figure
            label={copy.open}
            amount={sum(open.map((i) => i.faceAmount))}
            count={open.length}
          />
        </Link>
        <p className="flex flex-col rounded-card border-2 border-ink bg-card p-3">
          <Figure label={copy.done} amount={sum(done.map(paidAmount))} count={done.length} />
        </p>
      </div>
      <h3 className="label text-muted">{copy.list}</h3>
      {done.length === 0 ? (
        <p className="text-[15px] text-muted">{copy.empty}</p>
      ) : (
        <ul aria-label={copy.list} className="rounded-card border-2 border-ink bg-card">
          {done.slice(0, SHOWN).map((i) => (
            <li key={i.id} className="border-b border-ink/20 last:border-b-0">
              <Link
                to={detailPath(i, role)}
                className="flex min-h-14 items-center justify-between gap-3 px-3 py-2 active:bg-pressed"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">
                    {(role === 'supplier' ? i.buyer : i.supplier).legalName}
                  </span>
                  <span className="tabular text-sm text-muted">
                    {formatInvoiceRef(i.series, i.number)} · {formatDate(paidAt(i))}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold text-green">
                  {formatMoney(paidAmount(i))} <span className="text-xs">USDC</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
