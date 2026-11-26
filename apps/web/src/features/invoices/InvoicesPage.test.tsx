import type { Profile } from '@pronto/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { queryClient } from '@/api/queryClient';
import { updateSettings } from '@/mocks/db';
import { resetMockApi, server } from '@/mocks/server';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { InvoicesPage } from './InvoicesPage';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => resetMockApi());
afterEach(() => {
  logout();
  queryClient.clear();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderAt(path = '/facturas') {
  const router = createMemoryRouter(
    [
      { path: '/facturas', element: <InvoicesPage /> },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function loginWithProfile(address: string, profile: Profile) {
  updateSettings(address, { profile });
  await loginAs(address);
}

/** Invoice numbers on screen, sorted so the assertions do not depend on row order. */
const refs = () =>
  screen
    .queryAllByRole('link')
    .flatMap((a) => a.textContent?.match(/[EF]001-\d{3}/) ?? [])
    .sort();

const ALL_SUPPLIER = ['F001-115', 'F001-118', 'F001-120', 'F001-123', 'F001-124', 'F001-130'];

describe('InvoicesPage', () => {
  it('shows a loading skeleton and then every supplier invoice, without a back button', async () => {
    await loginAs(ADDR.supplier);
    renderAt();
    expect(screen.getByText('Cargando facturas')).toBeInTheDocument();
    expect(await screen.findByText(/F001-123/)).toBeInTheDocument();
    expect(screen.queryByText('Cargando facturas')).not.toBeInTheDocument();
    expect(refs()).toEqual(ALL_SUPPLIER);
    expect(screen.getByRole('heading', { level: 1, name: 'Facturas' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Volver' })).not.toBeInTheDocument();
  });

  it('with both roles, the tabs switch the list and are kept in the URL', async () => {
    await loginAs(ADDR.supplier);
    const router = renderAt();
    expect(screen.getByRole('tab', { name: 'Por cobrar' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Por pagar' }));
    expect(router.state.location.search).toBe('?tab=pagar');
    expect(await screen.findByText(/E001-045/)).toBeInTheDocument();
    expect(refs()).toEqual(['E001-045']);
    await userEvent.click(screen.getByRole('tab', { name: 'Por cobrar' }));
    expect(router.state.location.search).toBe('?tab=cobrar');
    expect(await screen.findByText(/F001-123/)).toBeInTheDocument();
  });

  it('opens the "Por pagar" side from the URL', async () => {
    await loginAs(ADDR.supplier);
    renderAt('/facturas?tab=pagar');
    expect(await screen.findByText(/E001-045/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Por pagar' })).toHaveAttribute('aria-selected', 'true');
  });

  it('a supplier profile has no tabs and ignores ?tab=pagar', async () => {
    await loginWithProfile(ADDR.supplier, 'supplier');
    renderAt('/facturas?tab=pagar');
    expect(await screen.findByText(/F001-123/)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(refs()).toEqual(ALL_SUPPLIER);
  });

  it('a buyer profile has no tabs and lists what it has to pay', async () => {
    await loginWithProfile(ADDR.buyer, 'buyer');
    renderAt();
    expect(await screen.findByText(/F001-123/)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(refs()).not.toContain('E001-045');
  });

  it('"Pendientes" leaves out collected and rejected; "Cerradas" shows only those', async () => {
    await loginAs(ADDR.supplier);
    renderAt();
    await screen.findByText(/F001-123/);
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Pendientes' }));
    expect(refs()).toEqual(['F001-115', 'F001-120', 'F001-123', 'F001-124']);
    expect(screen.getByRole('button', { name: 'Pendientes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cerradas' }));
    expect(refs()).toEqual(['F001-118', 'F001-130']);
  });

  it('searches by counterpart name (ignoring accents) and by invoice number', async () => {
    await loginAs(ADDR.buyer);
    renderAt('/facturas?tab=pagar');
    await screen.findByText(/F001-123/);
    const search = screen.getByRole('searchbox', { name: 'Buscar' });

    await userEvent.type(search, 'grafica andina');
    expect(refs().length).toBeGreaterThan(1);

    await userEvent.clear(search);
    await userEvent.type(search, 'f001-120');
    expect(refs()).toEqual(['F001-120']);

    await userEvent.clear(search);
    await userEvent.type(search, '124');
    expect(refs()).toEqual(['F001-124']);
  });

  it('with no results, one button brings back every invoice', async () => {
    await loginAs(ADDR.supplier);
    renderAt();
    await screen.findByText(/F001-123/);
    await userEvent.click(screen.getByRole('button', { name: 'Cerradas' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'zzz');
    expect(screen.getByText('No hay facturas que coincidan.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ver todas' }));
    expect(refs()).toEqual(ALL_SUPPLIER);
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('');
  });

  it('shows the error and loads the list after retrying', async () => {
    await loginAs(ADDR.supplier);
    server.use(
      http.get(
        '*/v1/invoices',
        () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 }),
        { once: true },
      ),
    );
    renderAt();
    const alert = await screen.findByRole('alert');
    await userEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByText(/F001-123/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('an empty supplier list offers "Nueva factura"', async () => {
    await loginWithProfile(ADDR.supplier, 'supplier');
    server.use(http.get('*/v1/invoices', () => HttpResponse.json([])));
    renderAt();
    expect(await screen.findByText('Aún no tienes facturas por cobrar.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nueva factura' })).toHaveAttribute(
      'href',
      '/facturas/nueva',
    );
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('an empty buyer list offers to share the company code', async () => {
    await loginWithProfile(ADDR.buyer, 'buyer');
    server.use(http.get('*/v1/invoices', () => HttpResponse.json([])));
    renderAt();
    expect(await screen.findByText('Aún no tienes facturas por pagar.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Compartir mi código' })).toHaveAttribute(
      'href',
      '/mi-codigo',
    );
  });
});
