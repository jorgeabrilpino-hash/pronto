import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HowItWorks } from '@/features/info/HowItWorks';
import { Connect } from '../Connect';
import { Welcome } from '../Welcome';
import { PROMOS } from './PromoCarousel';

const mocks = vi.hoisted(() => ({
  setWalletKind: vi.fn(),
  signIn: vi.fn(),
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
const currentDot = () =>
  screen
    .getAllByRole('button', { name: /^Ver anuncio \d de \d$/ })
    .findIndex((dot) => dot.getAttribute('aria-current') === 'true');

beforeEach(() => {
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

  it('offers five long buttons, in order, ending with the demo account', () => {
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

describe('welcome promotions', () => {
  it('with reduced motion shows every promo, the final figures and no rotation', () => {
    stubReducedMotion(true);
    vi.useFakeTimers();
    renderAt('/');
    for (const promo of PROMOS) expect(screen.getByText(promo.title)).toBeInTheDocument();
    expect(screen.getByText('Pagado')).toBeInTheDocument();
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
    expect(screen.getByRole('main')).toHaveTextContent(/1\s000,00 USDC/);
    expect(screen.queryByRole('button', { name: /Ver anuncio|Pausar|Reanudar/ })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
  });

  it('counts down to the amount paid today, then lands the stamp', () => {
    vi.useFakeTimers();
    renderAt('/');
    expect(screen.getByTestId('paid-figure')).toHaveTextContent(/1\s000,00/);
    expect(screen.queryByText('Pagado')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
    expect(screen.getByText('Pagado')).toBeInTheDocument();
  });

  it('rotates the promos and stops when paused', () => {
    vi.useFakeTimers();
    renderAt('/');
    for (const promo of PROMOS) expect(screen.getByText(promo.title)).toBeInTheDocument();
    expect(currentDot()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(currentDot()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pausar anuncios' }));
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(currentDot()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ver anuncio 3 de 4' }));
    expect(currentDot()).toBe(2);
    expect(screen.getByRole('button', { name: 'Reanudar anuncios' })).toBeInTheDocument();
  });

  it('keeps Entrar, teases three steps and makes no claim it cannot back', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/entrar');
    expect(screen.getByRole('link', { name: 'Cómo funciona' })).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'En 3 pasos' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    const text = screen.getByRole('main').textContent ?? '';
    expect(text).toMatch(/Ejemplo/);
    expect(text).toMatch(/Testnet/);
    expect(text).not.toMatch(/gratis|sin comisi|garantiz|rendimiento|usuarios|empresas ya/i);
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
