import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/api/session';
import { activateUsdc, type Funds, getFunds, getTestUsdc, TestUsdcError } from '@/chain/funds';
import { assertCanReceive, SendError, sendUsdc, unconfirmedSend } from '@/chain/send';
import { Settings } from '@/features/company/Settings';
import { Funds as FirstFunds } from '@/features/funds/Funds';
import { SUPPLIER_ADDRESS } from '@/mocks/addresses';
import { walletKind } from '@/wallet';
import { createDemoKeys, forgetDemoKeys, loadDemoKeys } from '@/wallet/demo';
import { WalletError } from '@/wallet/types';
import { WalletPage } from './WalletPage';

vi.mock('@/chain/funds', async (orig) => ({
  ...(await orig<typeof import('@/chain/funds')>()),
  getFunds: vi.fn(),
  activateUsdc: vi.fn(),
  getTestUsdc: vi.fn(),
}));
// The checks that need no network stay real.
vi.mock('@/chain/send', async (orig) => ({
  ...(await orig<typeof import('@/chain/send')>()),
  assertCanReceive: vi.fn(),
  sendUsdc: vi.fn(),
}));

const FAUCET = /grifo de Circle/;
const ASK = { name: 'Pedir USDC de prueba' };
const SEND = { name: 'Enviar USDC' };
const CONFIRM = { name: 'Confirmar y enviar' };
// A real key: the send form checks the address checksum.
const DESTINATION = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const TX = 'ab'.repeat(32);

const company = {
  id: 'c1',
  code: 'PR-7K4Q2M',
  legalName: 'Taller Norte SAC',
  ruc: '20100070970',
  sector: 'Metalmecánica',
  wallet: SUPPLIER_ADDRESS,
  profile: 'both' as const,
  fichaPublica: true,
  createdAt: '2026-11-01T00:00:00Z',
};

let balance: Funds;

function signInAs(address: string) {
  sessionStore.set({ address, token: 't', expiresAt: '2099-01-01T00:00:00Z', company: null });
}

/** Signs the visitor in as the demo account of this browser. */
function asDemo(): string {
  const address = createDemoKeys().me.publicKey();
  localStorage.setItem('pronto.wallet', 'demo');
  signInAs(address);
  return address;
}

/** No way to ask for free money: no button and no faucet link. */
function expectNoTestMoney() {
  expect(screen.queryByRole('button', { name: /de prueba/i })).toBeNull();
  expect(screen.queryByRole('link', { name: /grifo|faucet/i })).toBeNull();
  const links = [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
  expect(links.filter((href) => /faucet|friendbot/i.test(href))).toEqual([]);
}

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
  localStorage.clear();
  forgetDemoKeys();
  balance = { xlm: '9999.9999800', usdc: '120.5000000' };
  vi.mocked(getFunds).mockImplementation(async () => balance);
  vi.mocked(getTestUsdc).mockReset();
  vi.mocked(activateUsdc).mockReset();
  vi.mocked(assertCanReceive).mockReset().mockResolvedValue(undefined);
  vi.mocked(sendUsdc).mockReset().mockResolvedValue(TX);
  signInAs(SUPPLIER_ADDRESS);
});
afterEach(() => {
  // Unmounted first: a screen without a session has nothing to draw.
  cleanup();
  sessionStore.set(null);
});

describe('wallet screen of a real account', () => {
  it('offers deposit and send, shows real data and no test money', async () => {
    const router = renderScreen(<WalletPage />);
    expect(await screen.findByText('120,50')).toBeInTheDocument();
    expect(screen.getByText('9 999,99', { normalizer: (t) => t })).toBeInTheDocument();
    expect(screen.getByText(/para comisiones/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Depositar' })).toBeInTheDocument();
    expect(screen.getByText(/cualquier billetera Stellar en Testnet/)).toBeInTheDocument();
    expect(screen.getByText(SUPPLIER_ADDRESS)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR de tu dirección' })).toBeInTheDocument();
    expect(screen.getByRole('button', SEND)).toBeEnabled();
    expect(screen.getByRole('link', { name: /Ver en el explorador/ })).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/account/${SUPPLIER_ADDRESS}`,
    );
    expect(screen.getByText(/Red de prueba/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activar USDC' })).toBeNull();
    expectNoTestMoney();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it.each(['local', 'unknown-kind'])('has no test money with the %s kind either', async (kind) => {
    localStorage.setItem('pronto.wallet', kind);
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    expectNoTestMoney();
  });

  it('has no test money when only the stored kind says demo', async () => {
    createDemoKeys();
    localStorage.setItem('pronto.wallet', 'demo');
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    expectNoTestMoney();
  });

  it('copies the whole address', async () => {
    const user = userEvent.setup();
    renderScreen(<WalletPage />);
    await user.click(screen.getByRole('button', { name: 'Copiar dirección' }));
    expect(await screen.findByRole('button', { name: 'Dirección copiada' })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(SUPPLIER_ADDRESS);
  });

  it('offers activation while USDC is missing, and cannot send until then', async () => {
    balance = { xlm: '0', usdc: null };
    const call = deferred();
    vi.mocked(activateUsdc).mockImplementation(async () => {
      await call.promise;
      balance = { xlm: '9999.0000000', usdc: '0.0000000' };
    });
    renderScreen(<WalletPage />);
    expect(await screen.findByText('Falta activar')).toBeInTheDocument();
    expect(screen.queryByRole('button', SEND)).toBeNull();
    expectNoTestMoney();
    await userEvent.click(screen.getByRole('button', { name: 'Activar USDC' }));
    expect(await screen.findByRole('button', { name: /Activando/ })).toBeDisabled();
    call.resolve();
    // Nothing to send yet.
    expect(await screen.findByRole('button', SEND)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Activar USDC' })).toBeNull();
    expect(screen.queryByText('Falta activar')).toBeNull();
    expect(activateUsdc).toHaveBeenCalledWith(SUPPLIER_ADDRESS);
    expectNoTestMoney();
  });

  it('a balance that cannot be read shows one sentence and a retry', async () => {
    vi.mocked(getFunds).mockRejectedValueOnce(new Error('boom'));
    renderScreen(<WalletPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('120,50')).toBeInTheDocument();
  });
});

describe('sending USDC', () => {
  async function openSend() {
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    await userEvent.click(screen.getByRole('button', SEND));
    return screen.getByRole('dialog', { name: 'Enviar USDC' });
  }

  async function fill(destination: string, amount: string) {
    await userEvent.type(screen.getByLabelText('Dirección de destino'), destination);
    await userEvent.type(screen.getByLabelText('Importe'), amount);
    await userEvent.click(screen.getByRole('button', { name: 'Revisar envío' }));
  }

  it.each([
    ['GABC', '1', 'Esa dirección no es válida'],
    [SUPPLIER_ADDRESS, '1', 'No puedes enviarte a ti mismo'],
    [DESTINATION, '0', 'El importe debe ser mayor que cero'],
    [DESTINATION, '1.00000001', 'Escribe un importe con hasta 7 decimales'],
    [DESTINATION, '120.5000001', 'No te alcanza el saldo'],
  ])('stops %s / %s before asking the network', async (destination, amount, message) => {
    await openSend();
    await fill(destination, amount);
    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument();
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();
    expect(assertCanReceive).not.toHaveBeenCalled();
    expect(sendUsdc).not.toHaveBeenCalled();
  });

  it.each([
    ['no_account', 'Esa cuenta no existe en Testnet'],
    ['no_trustline', 'Esa cuenta aún no tiene USDC activado'],
  ] as const)('explains a destination with %s', async (kind, message) => {
    vi.mocked(assertCanReceive).mockRejectedValue(new SendError(kind));
    await openSend();
    await fill(DESTINATION, '1');
    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument();
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();
    expect(sendUsdc).not.toHaveBeenCalled();
  });

  it('asks to confirm the amount and the full destination before signing', async () => {
    const dialog = await openSend();
    await fill(DESTINATION, '12,5000001');
    expect(await screen.findByRole('button', CONFIRM)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('12,5000001 USDC');
    expect(within(dialog).getByText(DESTINATION)).toBeInTheDocument();
    expect(sendUsdc).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Corregir' }));
    expect(screen.getByLabelText('Importe')).toHaveValue('12,5000001');
    expect(sendUsdc).not.toHaveBeenCalled();
  });

  it('submits once, even on a double tap, and shows success only when accepted', async () => {
    let accept!: (hash: string) => void;
    vi.mocked(sendUsdc).mockImplementation(
      () =>
        new Promise((ok) => {
          accept = ok;
        }),
    );
    await openSend();
    await fill(DESTINATION, '12.5');
    const confirm = await screen.findByRole('button', CONFIRM);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(await screen.findByRole('button', { name: /Enviando/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Corregir' })).toBeNull();
    expect(screen.queryByText(/Enviaste/)).toBeNull();
    // Locked while the transaction is in flight.
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(sendUsdc).toHaveBeenCalledTimes(1);
    expect(sendUsdc).toHaveBeenCalledWith({
      from: SUPPLIER_ADDRESS,
      to: DESTINATION,
      amount: '12.5',
    });

    balance = { ...balance, usdc: '108.0000000' };
    accept(TX);
    expect(await screen.findByText('Enviaste 12,50 USDC')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver el envío/ })).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/tx/${TX}`,
    );
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();
    expect(await screen.findByText('108,00')).toBeInTheDocument();
    expect(sendUsdc).toHaveBeenCalledTimes(1);
  });

  it('with an unknown result says so and asks to check the explorer first', async () => {
    vi.mocked(sendUsdc).mockRejectedValue(new SendError('unknown', TX));
    await openSend();
    await fill(DESTINATION, '12.5');
    await userEvent.click(await screen.findByRole('button', CONFIRM));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No sabemos si el envío llegó');
    expect(alert).toHaveTextContent('Revísalo en el explorador antes de reintentar');
    expect(screen.getByRole('link', { name: /Ver el envío/ })).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/tx/${TX}`,
    );
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();
    expect(screen.queryByText(/Enviaste/)).toBeNull();

    // Closing and opening again does not hide the warning.
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    await userEvent.click(screen.getByRole('button', SEND));
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el envío llegó');
    expect(screen.queryByLabelText('Importe')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Ya revisé el explorador' }));
    expect(screen.getByLabelText('Importe')).toHaveValue('');
    expect(sendUsdc).toHaveBeenCalledTimes(1);
  });

  async function sendToUnknown() {
    vi.mocked(sendUsdc).mockRejectedValue(new SendError('unknown', TX));
    await openSend();
    await fill(DESTINATION, '12.5');
    await userEvent.click(await screen.findByRole('button', CONFIRM));
    await screen.findByRole('alert');
  }

  it('keeps the unknown warning after leaving the screen or reloading', async () => {
    await sendToUnknown();
    // A new screen with only what the browser stored, as after a reload.
    cleanup();
    await openSend();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No sabemos si el envío llegó');
    expect(screen.getByRole('dialog')).toHaveTextContent('12,50 USDC');
    expect(screen.getByRole('dialog')).toHaveTextContent(DESTINATION);
    expect(screen.getByRole('link', { name: /Ver el envío/ })).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/tx/${TX}`,
    );
    expect(screen.queryByLabelText('Importe')).toBeNull();
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Ya revisé el explorador' }));
    expect(screen.getByLabelText('Importe')).toHaveValue('');
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    await openSend();
    expect(screen.getByLabelText('Importe')).toBeInTheDocument();
    expect(sendUsdc).toHaveBeenCalledTimes(1);
  });

  it('the warning belongs to the sender: another account can send', async () => {
    await sendToUnknown();
    cleanup();
    signInAs(DESTINATION);
    await openSend();
    expect(screen.getByLabelText('Importe')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the warning of a send that a reload interrupted', async () => {
    unconfirmedSend.save(SUPPLIER_ADDRESS, {
      destination: DESTINATION,
      amount: '3',
      txHash: null,
      at: '2026-11-29T15:00:00.000Z',
    });
    await openSend();
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el envío llegó');
    expect(screen.queryByRole('link', { name: /Ver el envío/ })).toBeNull();
    expect(screen.queryByLabelText('Importe')).toBeNull();
  });

  it('does not confirm while another tab left a send to check', async () => {
    await openSend();
    await fill(DESTINATION, '12.5');
    const confirm = await screen.findByRole('button', CONFIRM);
    unconfirmedSend.save(SUPPLIER_ADDRESS, {
      destination: DESTINATION,
      amount: '3',
      txHash: TX,
      at: '2026-11-29T15:00:00.000Z',
    });
    await userEvent.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('No sabemos si el envío llegó');
    expect(sendUsdc).not.toHaveBeenCalled();
  });

  it('a storage that fails does not break the screen and keeps the warning', async () => {
    const broken = () => {
      throw new Error('SecurityError');
    };
    const read = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
      return key.startsWith('pronto.send.') ? broken() : read.call(this, key);
    });
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      return key.startsWith('pronto.send.') ? broken() : write.call(this, key, value);
    });
    try {
      await sendToUnknown();
      cleanup();
      await openSend();
      expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el envío llegó');
      await userEvent.click(screen.getByRole('button', { name: 'Ya revisé el explorador' }));
      expect(screen.getByLabelText('Importe')).toBeInTheDocument();
    } finally {
      vi.mocked(Storage.prototype.getItem).mockRestore();
      vi.mocked(Storage.prototype.setItem).mockRestore();
    }
  });

  it('refuses an ambiguous amount and says how to write it', async () => {
    await openSend();
    await fill(DESTINATION, '1,000');
    expect(await screen.findByText(/sin separador de miles/)).toBeInTheDocument();
    expect(screen.queryByRole('button', CONFIRM)).toBeNull();
    expect(sendUsdc).not.toHaveBeenCalled();
  });

  it('after a refusal nothing moved, and sending again is allowed', async () => {
    vi.mocked(sendUsdc).mockRejectedValueOnce(new SendError('rejected', TX));
    await openSend();
    await fill(DESTINATION, '12.5');
    await userEvent.click(await screen.findByRole('button', CONFIRM));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se movió dinero');
    await userEvent.click(screen.getByRole('button', CONFIRM));
    expect(await screen.findByText('Enviaste 12,50 USDC')).toBeInTheDocument();
    expect(sendUsdc).toHaveBeenCalledTimes(2);
  });

  it('a signature declined in the wallet is explained', async () => {
    vi.mocked(sendUsdc).mockRejectedValue(new WalletError('rejected'));
    await openSend();
    await fill(DESTINATION, '12.5');
    await userEvent.click(await screen.findByRole('button', CONFIRM));
    expect(await screen.findByRole('alert')).toHaveTextContent('No autorizaste la solicitud');
    expect(screen.getByRole('button', CONFIRM)).toBeEnabled();
  });
});

describe('wallet screen of the demo account', () => {
  it('keeps receive and test money, and offers no withdrawal', async () => {
    const address = asDemo();
    renderScreen(<WalletPage />);
    await screen.findByText('120,50');
    expect(screen.getByRole('heading', { name: 'Recibir' })).toBeInTheDocument();
    expect(screen.getByText(address)).toBeInTheDocument();
    expect(screen.getByRole('button', ASK)).toBeEnabled();
    expect(screen.queryByRole('button', SEND)).toBeNull();
    expect(screen.queryByRole('link', { name: FAUCET })).toBeNull();
  });

  it('asks for test USDC: loading, then success with the new balance', async () => {
    const address = asDemo();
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
    expect(getTestUsdc).toHaveBeenCalledWith(address);
    expect(screen.getByRole('link', { name: /Ver la compra en la red/ })).toHaveAttribute(
      'href',
      'https://stellar.expert/explorer/testnet/tx/abc123',
    );
  });

  it('with no path it says so and offers the Circle faucet', async () => {
    asDemo();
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
    asDemo();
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
});

describe('other doors to the wallet', () => {
  it('the profile has a wallet entry and copies the address, keeping the rest', async () => {
    sessionStore.setCompany(company);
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
    expect(screen.queryByRole('button', { name: 'Salir de la demo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reiniciar demo' })).toBeNull();
  });

  it('the demo profile offers leaving the demo', async () => {
    asDemo();
    sessionStore.setCompany(company);
    const router = renderScreen(<Settings />);
    expect(screen.getByText(/Cuenta demo/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Salir de la demo' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(sessionStore.get()).toBeNull();
    expect(walletKind()).toBe('kit');
    // The demo accounts stay: opening the demo again signs back in.
    expect(loadDemoKeys()).not.toBeNull();
  });

  it('restarting the demo needs a confirmation and goes back to its start', async () => {
    asDemo();
    sessionStore.setCompany(company);
    const router = renderScreen(<Settings />);
    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar demo' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }),
    );
    expect(loadDemoKeys()).not.toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar demo' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, reiniciar' }),
    );
    expect(loadDemoKeys()).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe('/demo'));
  });

  it('the first funds screen of a real account has no test money', async () => {
    balance = { xlm: '0', usdc: null };
    vi.mocked(activateUsdc).mockImplementation(async () => {
      balance = { xlm: '9999.0000000', usdc: '0.0000000' };
    });
    renderScreen(<FirstFunds />);
    expect(await screen.findByText('Falta activar')).toBeInTheDocument();
    expect(screen.queryByText(/fondos de prueba/i)).toBeNull();
    expectNoTestMoney();
    await userEvent.click(screen.getByRole('button', { name: 'Activar USDC' }));
    expect(await screen.findByRole('link', { name: 'Continuar' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('link', { name: 'Depositar USDC' })).toHaveAttribute(
      'href',
      '/cartera',
    );
    expectNoTestMoney();
  });

  it('the first funds screen of the demo gets test USDC in the app, with 2 decimals', async () => {
    asDemo();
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
