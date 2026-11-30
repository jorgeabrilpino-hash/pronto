import type { Profile } from '@pronto/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/endpoints';
import { sessionStore } from '@/api/session';
import { getFunds } from '@/chain/funds';
import { buildMovements } from '@/lib/movements';
import { rucFrom } from '@/lib/ruc';
import { resetMockApi, server } from '@/mocks/server';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { createDemoKeys, forgetDemoKeys } from '@/wallet/demo';
import { Home } from './Home';

vi.mock('@/chain/funds', async (orig) => ({
  ...(await orig<typeof import('@/chain/funds')>()),
  getFunds: vi.fn(),
}));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  resetMockApi();
  vi.mocked(getFunds).mockResolvedValue({ xlm: '9999.9999800', usdc: '1250.5000000' });
});
afterEach(() => {
  logout();
  server.resetHandlers();
  forgetDemoKeys();
  localStorage.clear();
});
afterAll(() => server.close());

async function signInAs(address: string, profile?: Profile) {
  await loginAs(address);
  if (profile) sessionStore.setCompany(await api.updateSettings({ profile }));
}

function renderHome(path = '/app') {
  const router = createMemoryRouter(
    [
      { path: '/app', element: <Home /> },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const region = (name: string) => screen.findByRole('region', { name });
const hrefs = (el: HTMLElement) =>
  within(el)
    .queryAllByRole('link')
    .map((a) => a.getAttribute('href'));
const plain = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, ' ');

async function actions() {
  const nav = await screen.findByRole('navigation', { name: 'Acciones' });
  return within(nav)
    .getAllByRole('link')
    .map((a) => [a.textContent, a.getAttribute('href')]);
}

async function ids(role: 'supplier' | 'buyer') {
  const list = await api.invoices(role);
  return (number: string) => list.find((i) => i.number === number)?.id ?? 'missing';
}

describe('home', () => {
  it('opens with the balance card, which leads to the wallet', async () => {
    await signInAs(ADDR.supplier);
    const router = renderHome();
    const card = await screen.findByRole('link', { name: /Ver mi cartera/ });
    await waitFor(() => expect(plain(card)).toContain('1 250,50'));
    expect(plain(card)).toContain('9 999,99 XLM para comisiones');
    expect(screen.getByRole('button', { name: 'Copiar dirección' })).toBeInTheDocument();
    await userEvent.click(card);
    expect(router.state.location.pathname).toBe('/cartera');
  });

  it.each([
    [
      'supplier',
      [
        ['Nueva factura', '/facturas/nueva'],
        ['Mi código', '/mi-codigo'],
        ['Cartera', '/cartera'],
      ],
    ],
    [
      'buyer',
      [
        ['Por pagar', '/facturas?tab=pagar'],
        ['Mis socios', '/contactos'],
        ['Cartera', '/cartera'],
      ],
    ],
    [
      'both',
      [
        ['Nueva factura', '/facturas/nueva'],
        ['Por pagar', '/facturas?tab=pagar'],
        ['Mis socios', '/contactos'],
        ['Cartera', '/cartera'],
      ],
    ],
  ] as const)('shows the actions of the %s profile', async (profile, expected) => {
    await signInAs(ADDR.supplier, profile);
    renderHome();
    expect(await actions()).toEqual(expected);
  });

  it.each([
    ['supplier', ['/esperar']],
    ['both', ['/esperar']],
    ['buyer', []],
  ] as const)('offers "¿Cuánto puedo esperar?" to who can collect: %s', async (profile, to) => {
    await signInAs(ADDR.supplier, profile);
    renderHome();
    await actions();
    const links = screen.queryAllByRole('link', { name: /¿Cuánto puedo esperar\?/ });
    expect(links.map((a) => a.getAttribute('href'))).toEqual(to);
  });

  it('lists as pending only what a supplier has to act on, linking to each detail', async () => {
    await signInAs(ADDR.supplier, 'supplier');
    const id = await ids('supplier');
    renderHome();
    const pending = await region('Pendientes');
    expect(within(pending).getByText('Requiere tu acción')).toBeInTheDocument();
    expect(hrefs(pending).sort()).toEqual([`/cobrar/${id('120')}`, `/cobrar/${id('130')}`].sort());
  });

  it('lists what a buyer has to confirm or recover', async () => {
    await signInAs(ADDR.buyer, 'buyer');
    const id = await ids('buyer');
    renderHome();
    const pending = await region('Pendientes');
    expect(hrefs(pending).sort()).toEqual([`/pagar/${id('124')}`, `/pagar/${id('115')}`].sort());
    expect(plain(pending)).toContain('Confirma la factura');
    expect(plain(pending)).toContain('Recupera tu reserva');
  });

  it('with both profiles the pendings cover both sides', async () => {
    await signInAs(ADDR.supplier);
    const mine = await ids('supplier');
    const owed = await ids('buyer');
    renderHome();
    const pending = await region('Pendientes');
    expect(hrefs(pending).sort()).toEqual(
      [`/cobrar/${mine('120')}`, `/cobrar/${mine('130')}`, `/pagar/${owed('45')}`].sort(),
    );
  });

  it('says so when nothing is pending and nothing has moved', async () => {
    await signInAs(ADDR.supplier);
    server.use(http.get('*/v1/invoices', () => HttpResponse.json([])));
    renderHome();
    expect(await screen.findByText('No tienes pendientes')).toBeInTheDocument();
    expect(screen.getByText('Aún no hay movimientos')).toBeInTheDocument();
    expect(screen.queryByText('Requiere tu acción')).toBeNull();
  });

  it('shows the latest 5 movements from the shared helper and a link to all', async () => {
    await signInAs(ADDR.supplier);
    const expected = buildMovements(
      await api.invoices('supplier'),
      await api.invoices('buyer'),
    ).slice(0, 5);
    renderHome();
    const section = await region('Últimos movimientos');
    expect(within(section).getByRole('link', { name: 'Ver todo' })).toHaveAttribute(
      'href',
      '/actividad',
    );
    const rows = within(within(section).getByRole('list')).getAllByRole('link');
    expect(rows).toHaveLength(5);
    rows.forEach((row, n) => {
      const movement = expected[n];
      expect(row).toHaveAttribute('href', movement?.href);
      expect(plain(row)).toContain(movement?.title);
      expect(plain(row)).toContain(movement?.invoiceRef);
      const sign = { in: 'Entra', out: 'Sale', none: '' }[movement?.direction ?? 'none'];
      if (sign) expect(plain(row)).toContain(sign);
      else expect(plain(row)).not.toMatch(/Entra|Sale/);
    });
  });

  it('marks money in and money out with a sign', async () => {
    await signInAs(ADDR.buyer, 'buyer');
    renderHome();
    const section = await region('Últimos movimientos');
    const out = within(section).getAllByText(/^− /)[0];
    expect(out).toBeDefined();
    expect(within(section).queryByText(/^\+ /)).toBeNull();

    cleanup();
    logout();
    await signInAs(ADDR.supplier, 'supplier');
    renderHome();
    expect((await screen.findAllByText(/^\+ 1\s782,00$/))[0]).toHaveClass('text-green');
  });

  it('summarises for a supplier what is still to collect and what was collected', async () => {
    await signInAs(ADDR.supplier, 'supplier');
    const id = await ids('supplier');
    renderHome();
    const summary = await region('Resumen');
    expect(plain(summary)).toContain('Por cobrar7 860,50 USDC');
    const paid = within(summary).getByRole('list', { name: 'Facturas cobradas' });
    expect(hrefs(paid)).toEqual([`/cobrar/${id('118')}`]);
    expect(plain(paid)).toContain('1 782,00');
    expect(within(summary).queryByRole('tablist')).toBeNull();
  });

  it('summarises for a buyer the recent payments and what is left to pay', async () => {
    await signInAs(ADDR.buyer, 'buyer');
    const id = await ids('buyer');
    renderHome();
    const summary = await region('Resumen');
    expect(plain(summary)).toContain('Por pagar7 860,50 USDC');
    const paid = within(summary).getByRole('list', { name: 'Pagos recientes' });
    expect(hrefs(paid)).toEqual([`/pagar/${id('118')}`]);
  });

  it('with both profiles the summary follows ?tab=pagar and can be switched', async () => {
    await signInAs(ADDR.supplier);
    const router = renderHome('/app?tab=pagar');
    const summary = await region('Resumen');
    expect(within(summary).getByRole('tab', { name: 'Por pagar' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(plain(summary)).toContain('3 200,00 USDC');
    await userEvent.click(within(summary).getByRole('tab', { name: 'Por cobrar' }));
    expect(router.state.location.search).toBe('?tab=cobrar');
    expect(plain(summary)).toContain('7 860,50 USDC');
  });

  it('labels the demo account as demo money', async () => {
    localStorage.setItem('pronto.wallet', 'demo');
    const address = createDemoKeys().me.publicKey();
    await loginAs(address);
    sessionStore.setCompany(
      await api.registerCompany({
        ruc: rucFrom('2077000001'),
        legalName: 'Demo Taller Andino SAC',
        sector: 'Demostración',
        profile: 'both',
      }),
    );
    renderHome();
    expect(await screen.findByText('Cuenta demo · dinero de prueba')).toBeInTheDocument();
  });

  it.each(['kit', 'demo'])(
    'never labels a real account nor offers it test money (stored kind: %s)',
    async (kind) => {
      localStorage.setItem('pronto.wallet', kind);
      createDemoKeys();
      await signInAs(ADDR.supplier);
      renderHome();
      await screen.findByText('Requiere tu acción');
      expect(screen.queryByText(/Cuenta demo/)).toBeNull();
      expect(screen.queryByRole('button', { name: /de prueba/i })).toBeNull();
      expect(screen.queryByRole('link', { name: /grifo|faucet|de prueba/i })).toBeNull();
    },
  );

  it('shows one sentence and a retry when the invoices cannot be read', async () => {
    await signInAs(ADDR.supplier);
    server.use(
      http.get('*/v1/invoices', () =>
        HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 }),
      ),
    );
    renderHome();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    server.resetHandlers();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Requiere tu acción')).toBeInTheDocument();
  });
});
