import type { Invoice, Role } from '@pronto/shared';
import { formatInvoiceRef } from './format';

export type MovementKind =
  | 'invoice_sent'
  | 'invoice_received'
  | 'offer_made'
  | 'offer_received'
  | 'collected'
  | 'paid'
  | 'reclaimed';

export interface Movement {
  id: string;
  kind: MovementKind;
  role: Role;
  title: string;
  counterpart: string;
  invoiceRef: string;
  /** Decimal string as the API sends it. */
  amount: string;
  /** Effect on this wallet's USDC: money in, money out, or none. */
  direction: 'in' | 'out' | 'none';
  at: string;
  /** Network transaction that proves it, when there is one. */
  txHash: string | null;
  href: string;
}

const TITLES: Record<MovementKind, string> = {
  invoice_sent: 'Factura enviada',
  invoice_received: 'Factura recibida',
  offer_made: 'Reservaste un pago',
  offer_received: 'Te ofrecieron pagar hoy',
  collected: 'Cobraste',
  paid: 'Pago entregado',
  reclaimed: 'Recuperaste tu reserva',
};

function fromInvoice(inv: Invoice, role: Role): Movement[] {
  const supplier = role === 'supplier';
  const base = {
    role,
    counterpart: (supplier ? inv.buyer : inv.supplier).legalName,
    invoiceRef: formatInvoiceRef(inv.series, inv.number),
    href: supplier ? `/cobrar/${inv.id}` : `/pagar/${inv.id}`,
  };
  const make = (
    kind: MovementKind,
    amount: string,
    direction: Movement['direction'],
    at: string,
    txHash: string | null,
  ): Movement => ({
    ...base,
    id: `${role}:${inv.id}:${kind}`,
    kind,
    title: TITLES[kind],
    amount,
    direction,
    at,
    txHash,
  });

  const list = [
    make(
      supplier ? 'invoice_sent' : 'invoice_received',
      inv.faceAmount,
      'none',
      inv.createdAt,
      null,
    ),
  ];
  const offer = inv.offer;
  // A draft or a failed offer never moved money.
  if (!offer || offer.chainStatus === 'pending' || offer.chainStatus === 'failed') return list;
  list.push(
    make(
      supplier ? 'offer_received' : 'offer_made',
      offer.netAmount,
      supplier ? 'none' : 'out',
      offer.createdAt,
      offer.txCreate,
    ),
  );
  if (offer.chainStatus === 'accepted') {
    list.push(
      make(
        supplier ? 'collected' : 'paid',
        offer.netAmount,
        // The buyer's money already left when it was reserved.
        supplier ? 'in' : 'none',
        offer.acceptedAt ?? offer.createdAt,
        offer.txAccept,
      ),
    );
  }
  if (offer.chainStatus === 'reclaimed' && !supplier) {
    // The API keeps no reclaim time; the expiry is the earliest it could have happened.
    list.push(make('reclaimed', offer.netAmount, 'in', offer.expiresAt, offer.txReclaim));
  }
  return list;
}

/** History of both sides, newest first. At equal times the later step comes first. */
export function buildMovements(supplier: Invoice[], buyer: Invoice[]): Movement[] {
  return [
    ...supplier.flatMap((i) => fromInvoice(i, 'supplier')),
    ...buyer.flatMap((i) => fromInvoice(i, 'buyer')),
  ]
    .map((movement, order) => ({ movement, order }))
    .sort((a, b) => Date.parse(b.movement.at) - Date.parse(a.movement.at) || b.order - a.order)
    .map(({ movement }) => movement);
}
