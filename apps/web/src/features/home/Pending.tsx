import type { DisplayStatus, Invoice, Role } from '@pronto/shared';
import { Link } from 'react-router';
import { IconAlert, IconBolt, IconCheck, IconDoc, IconReturn } from '@/components/icons';
import { detailPath, needsAction } from '@/features/invoices/status';
import { formatMoney, spokenMoney } from '@/features/wallet/format';
import { formatInvoiceRef } from '@/lib/format';

const SHOWN = 5;

export interface PendingItem {
  invoice: Invoice;
  role: Role;
}

/** Invoices whose next move is yours, the closest due date first. */
export function pendingItems(sides: Array<{ role: Role; list: Invoice[] }>): PendingItem[] {
  return sides
    .flatMap(({ role, list }) =>
      list.filter((i) => needsAction(i, role)).map((invoice) => ({ invoice, role })),
    )
    .sort((a, b) => a.invoice.dueDate.localeCompare(b.invoice.dueDate));
}

/** What the person has to do, in their words. */
const STEP: Partial<Record<DisplayStatus, { text: string; icon: typeof IconDoc; tone: string }>> = {
  offer_open: { text: 'Revisa la oferta de pago', icon: IconBolt, tone: 'bg-signal' },
  rejected: { text: 'Corrige la factura', icon: IconAlert, tone: 'bg-card text-danger' },
  sent: { text: 'Confirma la factura', icon: IconDoc, tone: 'bg-card' },
  offer_expired: { text: 'Recupera tu reserva', icon: IconReturn, tone: 'bg-card' },
};

function Row({ invoice, role }: PendingItem) {
  const step = STEP[invoice.displayStatus] ?? {
    text: 'Revisa la factura',
    icon: IconDoc,
    tone: 'bg-card',
  };
  const Icon = step.icon;
  const other = role === 'supplier' ? invoice.buyer : invoice.supplier;
  // With an offer in play, the money that moves is the reserved net.
  const amount =
    invoice.offer && ['offer_open', 'offer_expired'].includes(invoice.displayStatus)
      ? invoice.offer.netAmount
      : invoice.faceAmount;
  return (
    <li>
      <Link
        to={detailPath(invoice, role)}
        className="flex min-h-[72px] items-center gap-3 rounded-card border-2 border-ink bg-card p-3 active:bg-pressed"
      >
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-ink ${step.tone}`}
        >
          <Icon size={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{step.text}</span>
          <span className="tabular truncate text-sm text-muted">
            {other.legalName} · {formatInvoiceRef(invoice.series, invoice.number)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="sr-only">{spokenMoney(amount)}</span>
          <span aria-hidden="true" className="tabular font-semibold">
            {formatMoney(amount)}
          </span>
          <span aria-hidden="true" className="text-xs text-muted">
            {' '}
            USDC
          </span>
        </span>
      </Link>
    </li>
  );
}

export function Pending({ items }: { items: PendingItem[] }) {
  return (
    <section aria-labelledby="pendientes" className="flex flex-col gap-2">
      <h2 id="pendientes" className="text-lg font-bold">
        Pendientes
      </h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-card border-2 border-ink bg-card p-4">
          <IconCheck className="text-green" />
          <span>No tienes pendientes</span>
        </p>
      ) : (
        <>
          <p className="label text-muted">Requiere tu acción</p>
          <ul className="flex flex-col gap-2">
            {items.slice(0, SHOWN).map((item) => (
              <Row key={`${item.role}:${item.invoice.id}`} {...item} />
            ))}
          </ul>
          {items.length > SHOWN ? (
            <Link
              to="/facturas"
              className="inline-flex min-h-11 items-center self-start text-sm font-semibold underline underline-offset-4"
            >
              Ver las {items.length - SHOWN} restantes en Facturas
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
