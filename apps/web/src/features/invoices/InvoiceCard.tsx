import type { Invoice, Role } from '@pronto/shared';
import { useState } from 'react';
import { api } from '@/api/endpoints';
import { Amount } from '@/components/Amount';
import { IconDoc } from '@/components/icons';
import { ReceiptCard } from '@/components/ReceiptCard';
import { formatBps, formatDate, formatInvoiceRef } from '@/lib/format';
import { StatusChip } from './status';

/** Documents open only over https (or same origin in the demo), never with a live opener. */
function safeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.origin === window.location.origin;
  } catch {
    return false;
  }
}

function DocumentLink({ attachmentId, label }: { attachmentId: string; label: string }) {
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    const tab = window.open('', '_blank');
    try {
      const { url } = await api.attachmentUrl(attachmentId);
      if (!safeUrl(url)) throw new Error('unsafe url');
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    } catch {
      tab?.close();
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={open}
      disabled={busy}
      className="inline-flex min-h-11 items-center gap-2 self-start text-[15px] font-medium underline underline-offset-4 disabled:opacity-40"
    >
      <IconDoc size={18} />
      {label}
    </button>
  );
}

export function Label({ children }: { children: string }) {
  return (
    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
      {children}
    </span>
  );
}

/** Receipt ticket for an invoice: who, which invoice and the amount once; stub with dates. */
export function InvoiceCard({ inv, side }: { inv: Invoice; side: Role }) {
  const other = side === 'supplier' ? inv.buyer : inv.supplier;
  const doc = inv.attachments.find((a) => a.kind !== 'xml') ?? inv.attachments[0];
  return (
    <ReceiptCard
      body={
        <>
          {/* The status chip drops below instead of squeezing the legal name on phones. */}
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="min-w-[12rem] flex-1">
              <Label>{side === 'supplier' ? 'Cliente' : 'Proveedor'}</Label>
              <p className="text-lg font-semibold">{other.legalName}</p>
              <p className="tabular text-sm text-muted">RUC {other.ruc}</p>
            </div>
            <StatusChip inv={inv} role={side} />
          </div>
          <p className="tabular mt-2 text-sm text-muted">
            Factura {formatInvoiceRef(inv.series, inv.number)}
          </p>
          <Amount
            value={inv.faceAmount}
            currency
            className="text-[40px] font-semibold leading-none"
          />
        </>
      }
      stub={
        <>
          <div className="flex justify-between text-[15px]">
            <span className="text-muted">Vence</span>
            <span className="tabular">{formatDate(inv.dueDate)}</span>
          </div>
          {inv.maxDiscountBps !== null ? (
            <div className="flex justify-between text-[15px]">
              <span className="text-muted">Descuento máximo</span>
              <span className="tabular">{formatBps(inv.maxDiscountBps)}</span>
            </div>
          ) : null}
          {doc ? <DocumentLink attachmentId={doc.id} label="Ver documento" /> : null}
          {inv.agreementAttachment ? (
            <div className="flex flex-col">
              <p className="text-sm text-muted">
                Acuerdo de plazo adjunto · no verificado por Pronto
              </p>
              <DocumentLink attachmentId={inv.agreementAttachment.id} label="Abrir el acuerdo" />
            </div>
          ) : null}
        </>
      }
    />
  );
}
