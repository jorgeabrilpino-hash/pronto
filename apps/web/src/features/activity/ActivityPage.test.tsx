import type { Invoice, Profile } from '@pronto/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/api/endpoints';
import { queryClient } from '@/api/queryClient';
import { explorerUrl } from '@/components/NetworkSheet';
import { updateSettings } from '@/mocks/db';
import { resetMockApi, server } from '@/mocks/server';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { ActivityPage } from './ActivityPage';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => resetMockApi());
afterEach(() => {
  logout();
  queryClient.clear();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/actividad', element: <ActivityPage /> },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: ['/actividad'] },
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

/** The seeded collected invoice (1 800 at 1 %) with fixed dates, as the only supplier invoice. */
async function serveCollected(dates: { created: string; offered: string; accepted: string }) {
  const base = (await api.invoices('supplier')).find((i) => i.number === '118');
  if (!base?.offer) throw new Error('seed missing');
  const invoice: Invoice = {
    ...base,
    createdAt: dates.created,
    offer: { ...base.offer, createdAt: dates.offered, acceptedAt: dates.accepted },
  };
  server.use(
    http.get('*/v1/invoices', ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get('role') === 'supplier' ? [invoice] : [],
      ),
    ),
  );
  return { invoice, offer: base.offer };
}

// Midday UTC keeps the calendar day the same in any time zone the tests run in.
const FIXED = {
  created: '2026-01-10T12:00:00Z',
  offered: '2026-01-12T12:00:00Z',
  accepted: '2026-01-12T13:00:00Z',
};

const localTime = (iso: string) => {
  const d = new Date(iso);
  return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
};

const rows = () => screen.queryAllByRole('listitem');

describe('ActivityPage', () => {
  it('groups the history by day, newest first, without a back button', async () => {
    await loginAs(ADDR.supplier);
    await serveCollected(FIXED);
    renderPage();
    expect(screen.getByText('Cargando actividad')).toBeInTheDocument();

    const days = await screen.findAllByRole('heading', { level: 2 });
    expect(days.map((h) => h.textContent)).toEqual(['12 ene 2026', '10 ene 2026']);
    const latest = within(screen.getByRole('region', { name: '12 ene 2026' }));
    expect(latest.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Cobraste'),
      expect.stringContaining('Te ofrecieron pagar hoy'),
    ]);
    expect(
      within(screen.getByRole('region', { name: '10 ene 2026' })).getByText('Factura enviada'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Actividad' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Volver' })).not.toBeInTheDocument();
  });

  it('calls the current day "Hoy"', async () => {
    await loginAs(ADDR.supplier);
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    await serveCollected({ created: now, offered: now, accepted: now });
    renderPage();
    expect(await screen.findByRole('heading', { level: 2, name: 'Hoy' })).toBeInTheDocument();
  });

  it('each row shows counterpart, reference, amount, time and a link to the invoice', async () => {
    await loginAs(ADDR.supplier);
    const { invoice } = await serveCollected(FIXED);
    renderPage();
    await screen.findByText('Cobraste');

    const [collected, offered, sent] = rows().map((li) => within(li));
    if (!collected || !offered || !sent) throw new Error('rows missing');

    // The network link also names the movement, so match from the start of the row link.
    const detail = collected.getByRole('link', { name: /^Cobraste/ });
    expect(detail).toHaveAttribute('href', `/cobrar/${invoice.id}`);
    expect(detail).toHaveTextContent(`${invoice.buyer.legalName} · F001-118`);
    expect(detail).toHaveTextContent(localTime(FIXED.accepted));

    // Money in: sign and colour. No effect on the wallet: neither. Always two decimals.
    expect(collected.getByText('+1 782,00 USDC')).toHaveClass('text-green');
    expect(collected.getByText('Entran 1782,00 USDC')).toHaveClass('sr-only');
    expect(offered.getByText('1 782,00 USDC')).toHaveClass('text-muted');
    expect(sent.getByText('1 800,00 USDC')).toHaveClass('text-muted');
  });

  it('money that leaves is shown with a minus sign', async () => {
    await loginAs(ADDR.buyer);
    renderPage();
    const reserved = (await screen.findAllByText('Reservaste un pago'))[0]?.closest('li');
    if (!reserved) throw new Error('row missing');
    const amount = within(reserved).getByText(/^−.*,\d{2}\sUSDC$/);
    expect(amount).toHaveClass('text-ink');
    expect(within(reserved).getByText(/^Salen /)).toHaveClass('sr-only');
  });

  it('links to the network only when there is a transaction, outside the row link', async () => {
    await loginAs(ADDR.supplier);
    const { offer } = await serveCollected(FIXED);
    renderPage();
    await screen.findByText('Cobraste');

    const links = screen.getAllByRole('link', { name: /Ver en la red/ });
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      explorerUrl(offer.txAccept ?? ''),
      explorerUrl(offer.txCreate ?? ''),
    ]);
    for (const link of links) {
      expect(link.parentElement?.closest('a')).toBeNull();
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noreferrer');
    }
    const sent = rows()[2];
    if (!sent) throw new Error('row missing');
    expect(within(sent).getAllByRole('link')).toHaveLength(1);
  });

  it('"Dinero" keeps only what moved money', async () => {
    await loginAs(ADDR.supplier);
    await serveCollected(FIXED);
    renderPage();
    await screen.findByText('Cobraste');
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Dinero' }));
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('Cobraste')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '10 ene 2026' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Todo' }));
    expect(rows()).toHaveLength(3);
  });

  it('with no money yet, one button goes back to the whole history', async () => {
    await loginAs(ADDR.supplier);
    const sentOnly = (await api.invoices('supplier')).filter((i) => i.number === '124');
    server.use(
      http.get('*/v1/invoices', ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('role') === 'supplier' ? sentOnly : [],
        ),
      ),
    );
    renderPage();
    await screen.findByText('Factura enviada');
    await userEvent.click(screen.getByRole('button', { name: 'Dinero' }));
    expect(screen.getByText('Todavía no entra ni sale dinero.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todo' }));
    expect(screen.getByText('Factura enviada')).toBeInTheDocument();
  });

  it('a "both" profile mixes the two sides', async () => {
    await loginAs(ADDR.supplier);
    renderPage();
    expect(await screen.findByText('Factura recibida')).toBeInTheDocument();
    expect(screen.getAllByText('Factura enviada').length).toBeGreaterThan(0);
  });

  it('a supplier profile shows only its supplier history', async () => {
    await loginWithProfile(ADDR.supplier, 'supplier');
    renderPage();
    expect((await screen.findAllByText('Factura enviada')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Factura recibida')).not.toBeInTheDocument();
  });

  it('a buyer profile shows only its buyer history', async () => {
    await loginWithProfile(ADDR.buyer, 'buyer');
    renderPage();
    expect((await screen.findAllByText('Factura recibida')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Factura enviada')).not.toBeInTheDocument();
  });

  it('shows the error and loads the history after retrying', async () => {
    await loginWithProfile(ADDR.supplier, 'supplier');
    let failures = 1;
    server.use(
      http.get('*/v1/invoices', ({ request }) => {
        const role = new URL(request.url).searchParams.get('role');
        if (role === 'supplier' && failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 });
        }
        return undefined;
      }),
    );
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(rows()).toHaveLength(0);
    await userEvent.click(within(alert).getByRole('button'));
    expect((await screen.findAllByText('Factura enviada')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['supplier', 'Nueva factura', '/facturas/nueva'],
    ['buyer', 'Compartir mi código', '/mi-codigo'],
  ] as const)('an empty %s history offers "%s"', async (profile, label, href) => {
    await loginWithProfile(ADDR[profile], profile);
    server.use(http.get('*/v1/invoices', () => HttpResponse.json([])));
    renderPage();
    expect(await screen.findByText('Aún no hay movimientos.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
    expect(screen.queryByRole('button', { name: 'Dinero' })).not.toBeInTheDocument();
  });
});
