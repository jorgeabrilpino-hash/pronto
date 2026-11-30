import type { Invoice } from '@pronto/shared';
import { Link } from 'react-router';
import { daysBetween, formatAnnual, formatBps, formatDate, formatInvoiceRef } from '@/lib/format';
import { annualizedBps, formatUsdc, parseMoney } from '@/lib/money';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[15px] text-muted">{label}</dt>
      <dd className={`tabular text-right ${strong ? 'text-lg font-bold' : 'font-semibold'}`}>
        {value}
      </dd>
    </div>
  );
}

/** The supplier's decision, before collecting: today's money against waiting for the full amount. */
export function OfferTerms({ inv }: { inv: Invoice }) {
  const offer = inv.offer;
  if (!offer) return null;
  const net = parseMoney(offer.netAmount);
  const given = parseMoney(offer.discountAmount);
  // Counted to the original due date. Being paid late is not assumed: it would flatter the offer.
  const days = Math.max(1, daysBetween(new Date().toISOString().slice(0, 10), inv.dueDate));
  return (
    <section
      aria-label="Antes de decidir"
      className="flex flex-col gap-3 rounded-card border-2 border-ink bg-card p-4"
    >
      <h2 className="font-bold">Antes de decidir</h2>
      <dl className="flex flex-col gap-2">
        <Row label="Si cobras hoy" value={formatUsdc(net)} strong />
        <Row
          label={`Si esperas al ${formatDate(inv.dueDate)}`}
          value={formatUsdc(inv.faceAmount)}
        />
        <Row label="Cedes" value={`${formatUsdc(given)} (${formatBps(offer.discountBps)})`} />
      </dl>
      <p className="text-sm text-muted">
        Por adelantar {days} días, equivale a {formatAnnual(annualizedBps(given, net, days))} anual.
        Conviene si conseguir dinero por otro lado te cuesta más.
      </p>
      <p className="text-sm text-muted">
        Esperar no tiene descuento, pero Pronto no asegura que tu cliente pague en la fecha. La
        oferta de la factura {formatInvoiceRef(inv.series, inv.number)} vale hasta el{' '}
        {formatDate(offer.expiresAt)}.
      </p>
      <Link
        to="/esperar"
        className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold underline decoration-2 underline-offset-4"
      >
        ¿Cuánto puedo esperar?
      </Link>
    </section>
  );
}
