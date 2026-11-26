import type { Invoice } from '@pronto/shared';
import { describe, expect, it } from 'vitest';
import { buildMovements } from './movements';

const company = (legalName: string) => ({
  id: legalName,
  code: 'PR-AAAAAA',
  legalName,
  ruc: '20999999906',
});

function invoice(offer: Partial<NonNullable<Invoice['offer']>> | null): Invoice {
  return {
    id: 'i1',
    supplier: company('Proveedor'),
    buyer: company('Comprador'),
    series: 'F001',
    number: '7',
    faceAmount: '100.0000000',
    createdAt: '2026-11-20T10:00:00Z',
    offer: offer && {
      netAmount: '98.5000000',
      chainStatus: 'open',
      createdAt: '2026-11-21T10:00:00Z',
      acceptedAt: null,
      expiresAt: '2026-11-28T10:00:00Z',
      txCreate: 'c1',
      txAccept: null,
      txReclaim: null,
      ...offer,
    },
  } as Invoice;
}

describe('buildMovements', () => {
  it('a collected invoice is money in for the supplier, newest first', () => {
    const list = buildMovements(
      [invoice({ chainStatus: 'accepted', acceptedAt: '2026-11-22T10:00:00Z', txAccept: 'a1' })],
      [],
    );
    expect(list.map((m) => [m.kind, m.direction, m.amount, m.txHash, m.counterpart])).toEqual([
      ['collected', 'in', '98.5000000', 'a1', 'Comprador'],
      ['offer_received', 'none', '98.5000000', 'c1', 'Comprador'],
      ['invoice_sent', 'none', '100.0000000', null, 'Comprador'],
    ]);
    expect(list[0]?.href).toBe('/cobrar/i1');
  });

  it('for the buyer the money leaves once, when it is reserved', () => {
    const list = buildMovements(
      [],
      [invoice({ chainStatus: 'accepted', acceptedAt: '2026-11-22T10:00:00Z' })],
    );
    expect(list.filter((m) => m.direction === 'out').map((m) => m.kind)).toEqual(['offer_made']);
    expect(list[0]?.kind).toBe('paid');
    expect(list[0]?.href).toBe('/pagar/i1');
  });

  it('a reclaimed reservation comes back to the buyer', () => {
    const list = buildMovements([], [invoice({ chainStatus: 'reclaimed', txReclaim: 'r1' })]);
    expect(list[0]).toMatchObject({ kind: 'reclaimed', direction: 'in', txHash: 'r1' });
  });

  it.each(['pending', 'failed'] as const)('a %s offer shows no money movement', (chainStatus) => {
    const list = buildMovements([], [invoice({ chainStatus })]);
    expect(list.map((m) => m.kind)).toEqual(['invoice_received']);
  });
});
