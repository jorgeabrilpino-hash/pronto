import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HowItWorks } from '@/features/info/HowItWorks';
import { Connect } from '../Connect';
import { Welcome } from '../Welcome';
import { PROMOS } from './PromoCarousel';

const mocks = vi.hoisted(() => ({
  localAddress: vi.fn(async (): Promise<string | null> => null),
  setWalletKind: vi.fn(),
  forget: vi.fn(async () => undefined),
  signIn: vi.fn(),
}));

vi.mock('@/wallet/local', () => ({
  localWallet: { address: mocks.localAddress, forget: mocks.forget },
}));
vi.mock('@/wallet', () => ({ setWalletKind: mocks.setWalletKind }));
vi.mock('../signIn', () => ({
  signIn: mocks.signIn,
  nextRoute: (s: { company: unknown }) => (s.company ? '/app' : '/registro'),
}));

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
      { path: '/cuenta-prueba', element: <p>cuenta de prueba</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const ownPath = () => screen.getByRole('region', { name: 'Ya tengo billetera' });
const newPath = () =>
  screen.getByRole('region', { name: /Aún no tengo billetera|Mi cuenta de prueba/ });
const currentDot = () =>
  screen
    .getAllByRole('button', { name: /^Ver anuncio \d de \d$/ })
    .findIndex((dot) => dot.getAttribute('aria-current') === 'true');

describe('a forgotten PIN', () => {
  it('a browser that already has a test account says so in the title', async () => {
    mocks.localAddress.mockResolvedValue('GTEST');
    renderAt('/entrar');
    expect(await screen.findByRole('region', { name: 'Mi cuenta de prueba' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Aún no tengo billetera' })).toBeNull();
  });

  it('deletes the test account only after confirming, then offers a new one', async () => {
    mocks.localAddress.mockResolvedValue('GTEST');
    mocks.forget.mockClear();
    const router = renderAt('/entrar');
    await userEvent.click(await within(newPath()).findByRole('button', { name: 'Olvidé mi PIN' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/clave de recuperación/);
    expect(dialog).toHaveTextContent(/RUC/);
    expect(mocks.forget).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Borrar y crear otra' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/cuenta-prueba'));
    expect(mocks.forget).toHaveBeenCalledTimes(1);
  });
});

describe('how to create a Varial wallet', () => {
  it('is explained inside the app, with the official link', async () => {
    renderAt('/entrar');
    await userEvent.click(screen.getByText('¿Cómo creo mi billetera Varial?'));
    expect(ownPath()).toHaveTextContent(/frase de recuperación/);
    expect(ownPath()).toHaveTextContent(/Testnet/);
    expect(within(ownPath()).getByRole('link', { name: /varialwallet.com/ })).toHaveAttribute(
      'href',
      'https://varialwallet.com',
    );
  });
});

describe('retry after a failed sign-in', () => {
  it('retries the same wallet: a failed test account never switches to the extension', async () => {
    mocks.localAddress.mockResolvedValue('GTEST');
    mocks.signIn.mockRejectedValue(new Error('cancelled'));
    renderAt('/entrar');
    await userEvent.click(
      await within(newPath()).findByRole('button', { name: 'Entrar con mi cuenta de prueba' }),
    );
    await userEvent.click(await within(newPath()).findByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledTimes(2));
    expect(mocks.setWalletKind.mock.calls).toEqual([['local'], ['local']]);
  });
});

beforeEach(() => {
  mocks.localAddress.mockReset().mockResolvedValue(null);
  mocks.setWalletKind.mockReset();
  mocks.signIn.mockReset().mockResolvedValue({ company: { code: 'PR-AAAAAA' } });
  stubReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sign-in choices', () => {
  it('shows both paths, each with its own action and requirements', async () => {
    renderAt('/entrar');
    await waitFor(() => expect(mocks.localAddress).toHaveBeenCalled());

    expect(
      within(ownPath()).getByRole('button', { name: 'Conectar mi billetera' }),
    ).toBeInTheDocument();
    expect(ownPath()).toHaveTextContent(/Varial \(antes Freighter\)/);
    expect(ownPath()).toHaveTextContent(/extensión/);
    expect(ownPath()).toHaveTextContent(/computadora/);
    expect(ownPath()).toHaveTextContent(/Testnet/);
    expect(
      within(newPath()).getByRole('link', { name: 'Crear mi cuenta de prueba' }),
    ).toHaveAttribute('href', '/cuenta-prueba');
    expect(newPath()).toHaveTextContent(/PIN de 6 dígitos/);
    expect(newPath()).toHaveTextContent(/solo en este dispositivo/);
    expect(newPath()).toHaveTextContent(/sin valor real/i);
    expect(screen.queryByText(/WalletConnect/i)).toBeNull();
  });

  it('answers whether you can register and what signing does', async () => {
    renderAt('/entrar');
    await waitFor(() => expect(mocks.localAddress).toHaveBeenCalled());
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('Sí, puedes registrarte');
    expect(main).toHaveTextContent('No hay correo ni contraseña: tu billetera es tu cuenta.');
    expect(main).toHaveTextContent('Firmar solo prueba que es tuya. No mueve dinero.');
    expect(main).toHaveTextContent(/ya tiene empresa, entras directo/i);
    expect(main).toHaveTextContent(/RUC, razón social, rubro y perfil/);
  });

  it('offers entering with the test account that already lives in this browser', async () => {
    mocks.localAddress.mockResolvedValue('GLOCAL');
    const router = renderAt('/entrar');
    const enter = await within(
      await screen.findByRole('region', { name: 'Aún no tengo billetera' }),
    ).findByRole('button', { name: 'Entrar con mi cuenta de prueba' });
    expect(screen.queryByRole('link', { name: 'Crear mi cuenta de prueba' })).toBeNull();
    expect(
      within(ownPath()).getByRole('button', { name: 'Conectar mi billetera' }),
    ).toBeInTheDocument();

    await userEvent.click(enter);
    expect(mocks.setWalletKind).toHaveBeenCalledWith('local');
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it('connecting your own wallet signs in with the kit and sends a new one to register', async () => {
    mocks.signIn.mockResolvedValue({ company: null });
    const router = renderAt('/entrar');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar mi billetera' }));
    expect(mocks.setWalletKind).toHaveBeenCalledWith('kit');
    await waitFor(() => expect(router.state.location.pathname).toBe('/registro'));
  });

  it('shows the error next to the path that failed and retries', async () => {
    mocks.signIn.mockRejectedValueOnce(new Error('boom'));
    const router = renderAt('/entrar');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar mi billetera' }));
    const alert = await within(ownPath()).findByRole('alert');
    await userEvent.click(within(alert).getByRole('button'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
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
