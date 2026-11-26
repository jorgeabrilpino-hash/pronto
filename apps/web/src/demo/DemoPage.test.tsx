import type { Company } from '@pronto/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError } from '@/api/errors';
import { type Session, sessionStore } from '@/api/session';
import { SUPPLIER_ADDRESS } from '@/mocks/addresses';
import { DemoPage } from './DemoPage';
import { activeDemoSession, enterDemo, prepareDemo, resetDemo } from './setup';

const { envMock } = vi.hoisted(() => ({
  envMock: {
    apiUrl: 'http://api.test',
    useMocks: true,
    networkPassphrase: 'Test SDF Network ; September 2015',
    assetCode: 'USDC',
  },
}));
vi.mock('@/lib/env', () => ({ env: envMock }));
vi.mock('./setup', async (orig) => ({
  ...(await orig<typeof import('./setup')>()),
  prepareDemo: vi.fn(),
  enterDemo: vi.fn(),
  resetDemo: vi.fn(),
  activeDemoSession: vi.fn(),
}));

const company: Company = {
  id: '7b1d1f6e-2f0e-4a53-9a55-2a0a4a3a2a11',
  code: 'PR-7K4Q2M',
  legalName: 'Demo Taller Andino SAC',
  ruc: '20100070970',
  sector: 'Demostración',
  wallet: SUPPLIER_ADDRESS,
  profile: 'both',
  fichaPublica: true,
  createdAt: '2026-11-01T00:00:00Z',
};
const demoSession: Session = {
  address: SUPPLIER_ADDRESS,
  token: 'demo-token',
  expiresAt: '2099-01-01T00:00:00Z',
  company,
};
const realSession: Session = { ...demoSession, token: 'real-token' };

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/demo', element: <DemoPage /> },
      { path: '/app', element: <p>inicio</p> },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: ['/demo'] },
  );
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return router;
}

beforeEach(() => {
  localStorage.clear();
  envMock.networkPassphrase = 'Test SDF Network ; September 2015';
  vi.mocked(prepareDemo).mockReset().mockResolvedValue(demoSession);
  vi.mocked(enterDemo)
    .mockReset()
    .mockImplementation((s) => {
      localStorage.setItem('pronto.wallet', 'demo');
      sessionStore.set(s);
    });
  vi.mocked(resetDemo).mockReset();
  vi.mocked(activeDemoSession)
    .mockReset()
    .mockImplementation((s) => s?.token === 'demo-token');
});
afterEach(() => sessionStore.set(null));

describe('demo page', () => {
  it('starts on its own, asks nothing and ends signed in on the start screen', async () => {
    const router = renderPage();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(sessionStore.get()).toEqual(demoSession);
    expect(enterDemo).toHaveBeenCalledWith(demoSession);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows the progress steps and says the money has no value', async () => {
    vi.mocked(prepareDemo).mockImplementation(async (onStep) => {
      onStep?.('companies');
      return new Promise<Session>(() => undefined);
    });
    renderPage();
    const list = await screen.findByRole('list', { name: 'Preparando la demo' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    await waitFor(() =>
      expect(within(list).getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Registrando las empresas demo',
      ),
    );
    expect(screen.getByText(/dinero de prueba, sin valor/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('input')).toBeNull();
  });

  it('never replaces a real session without one tap', async () => {
    localStorage.setItem('pronto.wallet', 'kit');
    sessionStore.set(realSession);
    const router = renderPage();
    const start = await screen.findByRole('button', { name: 'Entrar a la demo' });
    expect(prepareDemo).not.toHaveBeenCalled();
    await userEvent.click(start);
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(sessionStore.get()?.token).toBe('demo-token');
  });

  it('goes straight in when the demo session is already open', async () => {
    localStorage.setItem('pronto.wallet', 'demo');
    sessionStore.set(demoSession);
    const router = renderPage();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(prepareDemo).not.toHaveBeenCalled();
  });

  it('after a restart, drops the old demo session and starts again', async () => {
    localStorage.setItem('pronto.wallet', 'demo');
    sessionStore.set({ ...demoSession, token: 'abandoned-demo-token' });
    vi.mocked(prepareDemo).mockImplementation(() => new Promise<Session>(() => undefined));
    renderPage();
    await waitFor(() => expect(prepareDemo).toHaveBeenCalled());
    expect(sessionStore.get()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Entrar a la demo' })).toBeNull();
  });

  it('does not enter when the person has already left the page', async () => {
    let finish!: (s: Session) => void;
    vi.mocked(prepareDemo).mockImplementation(
      () =>
        new Promise<Session>((ok) => {
          finish = ok;
        }),
    );
    const router = renderPage();
    await waitFor(() => expect(prepareDemo).toHaveBeenCalled());
    await router.navigate('/como-funciona');
    await screen.findByText('otra pantalla');
    finish(demoSession);
    await Promise.resolve();
    expect(enterDemo).not.toHaveBeenCalled();
    expect(sessionStore.get()).toBeNull();
  });

  it('refuses outside testnet, with nothing to tap that would start it', async () => {
    envMock.networkPassphrase = 'Public Global Stellar Network ; September 2015';
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La demo solo funciona en la red de prueba',
    );
    expect(prepareDemo).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /demo/i })).toBeNull();
  });

  it('after a failure offers one retry', async () => {
    vi.mocked(prepareDemo).mockRejectedValue(new NetworkError());
    const router = renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('La red no responde');
    vi.mocked(prepareDemo).mockResolvedValue(demoSession);
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(resetDemo).not.toHaveBeenCalled();
  });

  it('restarts with new accounts only after confirming', async () => {
    vi.mocked(prepareDemo).mockRejectedValue(new NetworkError());
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Reiniciar demo' }));
    let dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(resetDemo).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar demo' }));
    dialog = screen.getByRole('dialog');
    vi.mocked(prepareDemo).mockClear();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sí, reiniciar' }));
    expect(resetDemo).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(prepareDemo).toHaveBeenCalled());
  });
});
