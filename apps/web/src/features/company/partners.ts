import type { Invoice, Role } from '@pronto/shared';
import { parseMoney } from '@/lib/money';

/** What is still open with one partner. */
export interface PartnerOpen {
  count: number;
  total: bigint;
  /** Closest due date among the open invoices (ISO date). */
  nextDue: string;
}

const CLOSED = ['collected', 'cancelled', 'rejected'];

/** Open invoices grouped by the other company. `role` is the side the list was read from. */
export function openByPartner(invoices: Invoice[], role: Role): Map<string, PartnerOpen> {
  const byPartner = new Map<string, PartnerOpen>();
  for (const inv of invoices) {
    if (CLOSED.includes(inv.displayStatus)) continue;
    const id = (role === 'supplier' ? inv.buyer : inv.supplier).id;
    const current = byPartner.get(id);
    byPartner.set(id, {
      count: (current?.count ?? 0) + 1,
      total: (current?.total ?? 0n) + parseMoney(inv.faceAmount),
      nextDue: current && current.nextDue < inv.dueDate ? current.nextDue : inv.dueDate,
    });
  }
  return byPartner;
}
