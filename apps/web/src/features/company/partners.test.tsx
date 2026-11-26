import type { Invoice } from '@pronto/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/api/endpoints';
import { queryClient } from '@/api/queryClient';
import { resetMockApi, server } from '@/mocks/server';
import { routeTable } from '@/routes/router';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { openByPartner } from './partners';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => resetMockApi());
afterEach(() => {
  logout();
  queryClient.clear();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderAt(path: string) {
  const router = createMemoryRouter(routeTable, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const invoice = (id: string, face: string, due: string, displayStatus: string) =>
  ({
    supplier: { id: 'S' },
    buyer: { id },
    faceAmount: face,
    dueDate: due,
    displayStatus,
  }) as unknown as Invoice;

describe('openByPartner', () => {
  it('adds up what is still open per partner and keeps the closest due date', () => {
    const summary = openByPartner(
      [
        invoice('A', '100.5000000', '2026-12-20', 'sent'),
        invoice('A', '0.5000000', '2026-12-05', 'offer_open'),
        invoice('A', '999', '2026-12-01', 'collected'),
        invoice('B', '10', '2026-12-09', 'cancelled'),
        invoice('B', '10', '2026-12-09', 'rejected'),
      ],
      'supplier',
    );
    expect(summary.get('A')).toEqual({
      count: 2,
      total: 1_010_000_000n,
      nextDue: '2026-12-05',
    });
    expect(summary.has('B')).toBe(false);
  });
});

describe('my partners', () => {
  it('the new invoice offers saved clients, one tap away from confirming', async () => {
    await loginAs(ADDR.supplier);
    const [client] = await api.contacts('supplier');
    if (!client) throw new Error('seed has no client');
    renderAt('/facturas/nueva');
    expect(await screen.findByRole('heading', { name: 'Mis socios' })).toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole('button', { name: new RegExp(client.legalName) }),
    );
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled();
    expect(screen.getByText(`RUC ${client.ruc}`)).toBeInTheDocument();
  });

  it('shows what is pending with each supplier', async () => {
    await loginAs(ADDR.buyer);
    renderAt('/contactos');
    expect(await screen.findByRole('heading', { name: 'Mis socios' })).toBeInTheDocument();
    const tab = screen.queryByRole('tab', { name: 'Mis proveedores' });
    if (tab) await userEvent.click(tab);
    expect((await screen.findAllByText(/Por pagar: .* USDC · \d+ factura/)).length).toBeGreaterThan(
      0,
    );
  });
});
