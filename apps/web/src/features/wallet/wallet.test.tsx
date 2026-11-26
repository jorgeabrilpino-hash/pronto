import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/api/session';
import { activateUsdc, type Funds, getFunds, getTestUsdc, TestUsdcError } from '@/chain/funds';
import { prepareTestAccount } from '@/chain/testAccount';
import { FundStep } from '@/features/auth/testAccount/FundStep';
import { Settings } from '@/features/company/Settings';
import { Funds as FirstFunds } from '@/features/funds/Funds';
import { SUPPLIER_ADDRESS } from '@/mocks/addresses';
import { WalletPage } from './WalletPage';

vi.mock('@/chain/funds', async (orig) => ({
  ...(await orig<typeof import('@/chain/funds')>()),
  getFunds: vi.fn(),
  activateUsdc: vi.fn(),
  getTestUsdc: vi.fn(),
}));
vi.mock('@/chain/testAccount', () => ({ prepareTestAccount: vi.fn() }));

const FAUCET = /grifo de Circle/;
const ASK = { name: 'Pedir USDC de prueba' };

let balance: Funds;

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function renderScreen(element: ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/cartera', element },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: ['/cartera'] },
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

beforeEach(() => {
  balance = { xlm: '9999.9999800', usdc: '120.5000000' };
  vi.mocked(getFunds).mockImplementation(async () => balance);
  vi.mocked(getTestUsdc).mockReset();
  vi.mocked(activateUsdc).mockReset();
  vi.mocked(prepareTestAccount).mockReset();
  sessionStore.set({
    address: SUPPLIER_ADDRESS,
    token: 't',
    expiresAt: '2099-01-01T00:00:00Z',
    company: null,
  });
});
afterEach(() => sessionStore.set(null));

describe('wallet screen', () => {
  it('shows balances, the full address, the QR, the explorer link and the testnet note', async () => {
    const router = renderScreen(<WalletPage />);
    expect(await screen.findByText('120,50')).toBeInTheDocument();
    expect(screen.getByText('9\u202f999,99', { normalizer: (t) => t })).toBeInTheDocument();
    expect(screen.getByText(/para comisiones/)).toBeInTheDocument();
    expect(screen.getByText(SUPPLIER_ADDRESS)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recibir' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR de tu dirección' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver en el explorador/ })).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/account/${SUPPLIER_ADDRESS}`,
    );
    expect(screen.getByText('Red de prueba, sin valor real')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: FAUCET })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Activar USDC' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it('copies the whole address', async () => {
    const user = userEvent.setup();
    renderScreen(<WalletPage />);
    await user.click(screen.getByRole('button', { name: 'Copiar dirección' }));
    expect(await screen.findByRole('button', { name: 'Dirección copiada' })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(SUPPLIER_ADDRESS);
  });

  it('asks for test USDC: loading, then success with the new balance', async () => {
    const call = deferred();
    vi.mocked(getTestUsdc).mockImplementation(async () => {
      await call.promise;
      balance = { ...balance, usdc: '320.5000000' };
      return 'abc123';
    });
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    await userEvent.click(screen.getByRole('button', ASK));
    const busy = await screen.findByRole('button', { name: /Pidiendo USDC/ });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');

    call.resolve();
    expect(await screen.findByText('Llegaron 200,00 USDC de prueba')).toBeInTheDocument();
    expect(await screen.findByText('320,50')).toBeInTheDocument();
    expect(screen.getByRole('button', ASK)).toBeEnabled();
    expect(getTestUsdc).toHaveBeenCalledWith(SUPPLIER_ADDRESS);
    expect(screen.getByRole('link', { name: /Ver la compra en la red/ })).toHaveAttribute(
      'href',
      'https://stellar.expert/explorer/testnet/tx/abc123',
    );
  });

  it('with no path it says so and offers the Circle faucet', async () => {
    vi.mocked(getTestUsdc).mockRejectedValue(new TestUsdcError('no_path'));
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    await userEvent.click(screen.getByRole('button', ASK));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ahora no hay cambio de XLM a USDC en la red de prueba',
    );
    expect(screen.getByRole('link', { name: FAUCET })).toHaveAttribute(
      'href',
      'https://faucet.circle.com',
    );
    expect(screen.getByRole('button', ASK)).toBeEnabled();
    expect(screen.queryByText(/Llegaron/)).toBeNull();
  });

  it('offers activation when USDC is missing and never runs two transactions at once', async () => {
    balance = { xlm: '10000.0000000', usdc: null };
    const call = deferred();
    vi.mocked(activateUsdc).mockImplementation(async () => {
      await call.promise;
      balance = { ...balance, usdc: '0.0000000' };
    });
    renderScreen(<WalletPage />);
    expect(await screen.findByText('Falta activar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Activar USDC' }));
    await waitFor(() => expect(screen.getByRole('button', ASK)).toBeDisabled());
    call.resolve();
    expect(await screen.findByText('0,00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activar USDC' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', ASK)).toBeEnabled());
  });

  it('a balance that cannot be read shows one sentence and a retry', async () => {
    vi.mocked(getFunds).mockRejectedValueOnce(new Error('boom'));
    renderScreen(<WalletPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('120,50')).toBeInTheDocument();
  });
});

describe('test account funding step', () => {
  it('offers test USDC inside the app once the account is ready', async () => {
    const ready = deferred();
    vi.mocked(prepareTestAccount).mockReturnValue(ready.promise);
    vi.mocked(getTestUsdc).mockResolvedValue('abc123');
    renderScreen(<FundStep address={SUPPLIER_ADDRESS} />);
    expect(screen.queryByRole('button', ASK)).toBeNull();

    ready.resolve();
    await userEvent.click(await screen.findByRole('button', ASK));
    expect(await screen.findByText('Llegaron 200,00 USDC de prueba')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: FAUCET })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copiar mi dirección' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    expect(screen.getByText(/Cuenta de prueba, sin valor real/)).toBeInTheDocument();
  });

  it('keeps the Circle faucet when the account could not be prepared', async () => {
    vi.mocked(prepareTestAccount).mockRejectedValue(new Error('boom'));
    renderScreen(<FundStep address={SUPPLIER_ADDRESS} />);
    expect(await screen.findByRole('link', { name: FAUCET })).toBeInTheDocument();
    expect(screen.queryByRole('button', ASK)).toBeNull();
  });
});

describe('other doors to the wallet', () => {
  it('the profile has a wallet entry and copies the address, keeping the rest', async () => {
    sessionStore.setCompany({
      id: 'c1',
      code: 'PR-7K4Q2M',
      legalName: 'Taller Norte SAC',
      ruc: '20100070970',
      sector: 'Metalmecánica',
      wallet: SUPPLIER_ADDRESS,
      profile: 'both',
      fichaPublica: true,
      createdAt: '2026-11-01T00:00:00Z',
    });
    const user = userEvent.setup();
    renderScreen(<Settings />);
    expect(screen.getByRole('link', { name: 'Mi cartera' })).toHaveAttribute('href', '/cartera');
    await user.click(screen.getByRole('button', { name: 'Copiar dirección' }));
    expect(await navigator.clipboard.readText()).toBe(SUPPLIER_ADDRESS);
    for (const name of ['Mi código', 'Mis socios', 'Pronto en la red', 'Cómo funciona']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('the first funds screen gets test USDC in the app, with 2 decimals', async () => {
    balance = { xlm: '10000.0000000', usdc: null };
    vi.mocked(getTestUsdc).mockImplementation(async () => {
      balance = { ...balance, usdc: '200.0000000' };
      return null;
    });
    renderScreen(<FirstFunds />);
    expect(await screen.findByText('Falta activar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar USDC' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: FAUCET })).toBeNull();
    await userEvent.click(screen.getByRole('button', ASK));
    expect(await screen.findByText('200,00 USDC')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continuar' })).toHaveAttribute('href', '/app');
  });
});
