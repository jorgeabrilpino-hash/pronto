import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HowItWorks } from '@/features/info/HowItWorks';
import { Connect } from '../Connect';
import { Welcome } from '../Welcome';

const mocks = vi.hoisted(() => ({
  setWalletKind: vi.fn(),
  signIn: vi.fn(),
  google: false,
}));

vi.mock('@/wallet', () => ({ setWalletKind: mocks.setWalletKind }));
vi.mock('../signIn', () => ({
  signIn: mocks.signIn,
  nextRoute: (s: { company: unknown }) => (s.company ? '/app' : '/registro'),
}));
vi.mock('@/lib/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/env')>();
  return {
    env: {
      ...original.env,
      supabaseUrl: 'http://supabase.test',
      supabasePublishableKey: 'test-publishable-key',
      get enableGoogle() {
        return mocks.google;
      },
    },
  };
});

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Welcome /> },
      { path: '/entrar', element: <Connect /> },
      { path: '/como-funciona', element: <HowItWorks /> },
      { path: '/app', element: <p>app</p> },
      { path: '/registro', element: <p>registro</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const walletPath = () => screen.getByRole('region', { name: 'Con tu billetera' });
const walletButton = () => screen.getByRole('button', { name: 'Continuar con mi billetera' });

beforeEach(() => {
  mocks.google = false;
  mocks.setWalletKind.mockReset();
  mocks.signIn.mockReset().mockResolvedValue({ company: { code: 'PR-AAAAAA' } });
  stubReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('how to create a Varial wallet', () => {
  it('is explained inside the app, collapsed, with the official link', async () => {
    renderAt('/entrar');
    const summary = screen.getByText('¿Cómo creo mi billetera Varial?');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(summary);
    expect(walletPath()).toHaveTextContent(/frase de recuperación/);
    expect(walletPath()).toHaveTextContent(/Testnet/);
    expect(walletPath()).toHaveTextContent('«Continuar con mi billetera»');
    expect(walletPath()).not.toHaveTextContent(/de prueba/);
    expect(within(walletPath()).getByRole('link', { name: /varialwallet.com/ })).toHaveAttribute(
      'href',
      'https://varialwallet.com',
    );
  });
});

describe('sign-in choices', () => {
  const ways = () =>
    Array.from(screen.getByRole('main').querySelectorAll('a, button')).filter(
      (el) => !el.closest('details'),
    );

  it('offers four long buttons while Google is switched off', () => {
    mocks.google = false;
    renderAt('/entrar');
    expect(ways().map((el) => el.textContent)).toEqual([
      'Continuar con mi billetera',
      'Registrarme con correo',
      'Iniciar sesión',
      'Probar la cuenta demo',
    ]);
  });

  it('with Google enabled offers five, in order, ending with the demo account', () => {
    mocks.google = true;
    renderAt('/entrar');
    expect(ways().map((el) => el.textContent)).toEqual([
      'Continuar con mi billetera',
      'Continuar con Google',
      'Registrarme con correo',
      'Iniciar sesión',
      'Probar la cuenta demo',
    ]);
    for (const way of ways()) expect(way.className).toContain('w-full');
    expect(screen.getByRole('link', { name: 'Registrarme con correo' })).toHaveAttribute(
      'href',
      '/registrarme',
    );
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/iniciar-sesion',
    );
    expect(screen.getByRole('link', { name: 'Probar la cuenta demo' })).toHaveAttribute(
      'href',
      '/demo',
    );
  });

  it('keeps orange for the wallet only', () => {
    renderAt('/entrar');
    expect(ways().filter((el) => el.className.includes('bg-signal'))).toEqual([walletButton()]);
  });

  it('no longer offers the PIN test account', () => {
    renderAt('/entrar');
    expect(screen.getByRole('main').textContent).not.toMatch(/PIN|cuenta de prueba|WalletConnect/i);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('connecting your wallet signs in with the kit and sends a new one to register', async () => {
    mocks.signIn.mockResolvedValue({ company: null });
    const router = renderAt('/entrar');
    await userEvent.click(walletButton());
    expect(mocks.setWalletKind).toHaveBeenCalledWith('kit');
    await waitFor(() => expect(router.state.location.pathname).toBe('/registro'));
  });

  it('shows the error next to the wallet button and retries the same action', async () => {
    mocks.signIn.mockRejectedValueOnce(new Error('boom'));
    const router = renderAt('/entrar');
    await userEvent.click(walletButton());
    const alert = await within(walletPath()).findByRole('alert');
    await userEvent.click(within(alert).getByRole('button'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(mocks.setWalletKind.mock.calls).toEqual([['kit'], ['kit']]);
  });
});

describe('how it works', () => {
  it('walks both sides through four steps and invites a visitor to enter', () => {
    renderAt('/como-funciona');
    const walk = screen.getByRole('list', { name: 'El recorrido' });
    const steps = within(walk).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    for (const step of steps) {
      expect(step).toHaveTextContent('Proveedor');
      expect(step).toHaveTextContent('Comprador');
    }
    expect(screen.getByRole('main')).toHaveTextContent(/comisión/);
    expect(screen.getByRole('main')).toHaveTextContent(/18,5\s%/);
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/entrar');
  });
});
