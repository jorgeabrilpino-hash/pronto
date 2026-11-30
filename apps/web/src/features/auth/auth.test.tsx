import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/api/session';
import { browser } from '@/identity/google';
import { pendingIdentity } from '@/identity/pending';
import { NEW_ADDRESS, SUPPLIER_ADDRESS } from '@/mocks/addresses';
import { resetMockIdentities } from '@/mocks/handlers';
import { resetMockApi, server } from '@/mocks/server';
import { mockWallet, selectMockAccount } from '@/wallet/mock';
import { GoogleReturnPage, LinkWalletPage, LoginPage, RegisterEmailPage } from './access';
import { safeReturnPath } from './access/returnPath';
import { Connect } from './Connect';
import { Register } from './Register';
import { RequireAuth } from './RequireAuth';
import { signOut } from './signIn';
import { Welcome } from './Welcome';

const mocks = vi.hoisted(() => ({
  config: { url: '', key: '', google: true },
  setWalletKind: vi.fn(),
  disconnect: vi.fn(async () => undefined),
}));

vi.mock('@/chain/challenge', () => ({ assertChallenge: () => undefined }));
vi.mock('@/wallet', async () => {
  const { mockWallet } = await import('@/wallet/mock');
  return {
    wallet: {
      connect: () => mockWallet.connect(),
      sign: (xdr: string, address: string) => mockWallet.sign(xdr, address),
      disconnect: mocks.disconnect,
    },
    walletKind: () => 'kit',
    setWalletKind: mocks.setWalletKind,
  };
});
vi.mock('@/lib/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/env')>();
  return {
    env: {
      ...original.env,
      get supabaseUrl() {
        return mocks.config.url;
      },
      get supabasePublishableKey() {
        return mocks.config.key;
      },
      get enableGoogle() {
        return mocks.config.google;
      },
    },
  };
});

const SUPABASE = 'http://supabase.test';
const EMAIL = 'ana@taller.pe';
/** The mock API reads the email out of a token written this way. */
const TOKEN = `mock-identity:${EMAIL}`;
const SECRET = 'correct-horse-battery';
const WALLET_BUTTON = 'Continuar con mi billetera';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  resetMockApi();
  resetMockIdentities();
  mocks.config.url = SUPABASE;
  mocks.config.key = 'test-publishable-key';
  mocks.config.google = true;
  mocks.setWalletKind.mockClear();
  mocks.disconnect.mockClear();
  selectMockAccount(SUPPLIER_ADDRESS);
  sessionStorage.clear();
  pendingIdentity.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  sessionStore.set(null);
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

type Entry = string | { pathname: string; search?: string; state?: unknown };

const routes = [
  { path: '/', element: <Welcome /> },
  { path: '/entrar', element: <Connect /> },
  { path: '/registro', element: <Register /> },
  { path: '/registrarme', element: <RegisterEmailPage /> },
  { path: '/iniciar-sesion', element: <LoginPage /> },
  { path: '/conectar-billetera', element: <LinkWalletPage /> },
  { path: '/acceso/google', element: <GoogleReturnPage /> },
  { path: '/demo', element: <p>demo</p> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/app', element: <p>inicio</p> },
      { path: '/facturas', element: <p>facturas</p> },
      { path: '/fondos', element: <p>fondos</p> },
    ],
  },
];

function renderAt(entry: Entry, { strict = false } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  const tree = (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  return router;
}

type Router = ReturnType<typeof renderAt>;

const at = (router: Router, path: string) =>
  waitFor(() => {
    const { pathname, search } = router.state.location;
    expect(pathname + search).toBe(path);
  });

function storedText(): string {
  return JSON.stringify([{ ...sessionStorage }, { ...localStorage }]);
}

const supabaseToken = (path: 'signup' | 'token') =>
  http.post(`${SUPABASE}/auth/v1/${path}`, () => HttpResponse.json({ access_token: TOKEN }));

const googleSettings = (google: boolean) =>
  http.get(`${SUPABASE}/auth/v1/settings`, () => HttpResponse.json({ external: { google } }));

const apiError = (path: string, code: string, status: number) =>
  http.post(
    `*/v1${path}`,
    () => HttpResponse.json({ error: { code, message: 'raw' } }, { status }),
    { once: true },
  );

/** An exchange that finds the email already joined to `wallet`. */
const linkedExchange = (wallet: string, company: unknown = null) =>
  http.post('*/v1/auth/exchange', () =>
    HttpResponse.json({
      linked: true,
      email: EMAIL,
      wallet,
      token: `mock.${wallet}.abcdef`,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
      company,
    }),
  );

async function fillRegister(password = SECRET, repeat = password) {
  await userEvent.type(screen.getByLabelText('Correo'), EMAIL);
  await userEvent.type(screen.getByLabelText('Contraseña'), password);
  await userEvent.type(screen.getByLabelText('Repite la contraseña'), repeat);
  await userEvent.click(screen.getByRole('button', { name: 'Crear mi cuenta' }));
}

async function fillLogin() {
  await userEvent.type(screen.getByLabelText('Correo'), EMAIL);
  await userEvent.type(screen.getByLabelText('Contraseña'), SECRET);
  await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('sign in with the wallet', () => {
  it('a registered wallet goes straight to the app, with no role choice', async () => {
    const router = renderAt('/');
    await userEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    await userEvent.click(await screen.findByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/app');
    expect(mocks.setWalletKind).toHaveBeenCalledWith('kit');
  });

  it('a new wallet registers, sees its code and QR, then continues to funds', async () => {
    selectMockAccount(NEW_ADDRESS);
    const router = renderAt('/');
    await userEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    await userEvent.click(await screen.findByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/registro');

    await userEvent.type(await screen.findByLabelText('RUC'), '20601234560');
    expect(await screen.findByText('Ese RUC no es válido')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('RUC'));
    await userEvent.type(screen.getByLabelText('RUC'), '20100070970');
    await userEvent.type(screen.getByLabelText('Razón social'), 'Taller Norte SAC');
    await userEvent.type(screen.getByLabelText('Rubro'), 'Metalmecánica');
    // Two kinds of account only: pay, or pay and get paid. Nobody is "seller only".
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Solo pago/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Pago y cobro/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Registrar empresa' }));

    expect(await screen.findByText(/^PR-[2-9A-Z]{6}$/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^QR de PR-/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await at(router, '/fondos');
  }, 20_000);

  it('the welcome offers Entrar and Cómo funciona, never a role', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cómo funciona' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Proveedor|Comprador|Empresa nueva/ })).toBeNull();
  });

  it('offers the demo account as a plain link that asks for nothing', () => {
    renderAt('/entrar');
    expect(screen.getByRole('link', { name: 'Probar la cuenta demo' })).toHaveAttribute(
      'href',
      '/demo',
    );
  });

  it('forgets an identity that was waiting once the wallet signs in directly', async () => {
    pendingIdentity.save({ accessToken: TOKEN, email: EMAIL });
    const router = renderAt('/entrar');
    await userEvent.click(screen.getByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/app');
    expect(pendingIdentity.load()).toBeNull();
  });

  it('signing out also drops an identity that was waiting', async () => {
    pendingIdentity.save({ accessToken: TOKEN, email: EMAIL });
    await signOut();
    expect(pendingIdentity.load()).toBeNull();
  });

  it('an anonymous visitor to the registration is sent to Entrar', async () => {
    const router = renderAt('/registro');
    await at(router, '/entrar');
  });
});

describe('return to the page that was asked for', () => {
  it('remembers path and query, and goes back there after the wallet signs in', async () => {
    const router = renderAt('/facturas?estado=sent');
    await at(router, '/entrar');
    expect(router.state.location.state).toEqual({ from: '/facturas?estado=sent' });
    await userEvent.click(await screen.findByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/facturas?estado=sent');
  });

  it('a wallet without a company registers first', async () => {
    selectMockAccount(NEW_ADDRESS);
    const router = renderAt('/facturas');
    await userEvent.click(await screen.findByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/registro');
  });

  it('keeps the destination through the log in screens', async () => {
    server.use(supabaseToken('token'), linkedExchange(SUPPLIER_ADDRESS, companyFixture()));
    const router = renderAt('/facturas?estado=sent');
    await userEvent.click(await screen.findByRole('link', { name: 'Registrarme con correo' }));
    await userEvent.click(await screen.findByRole('link', { name: 'Ya tengo cuenta' }));
    await fillLogin();
    await at(router, '/facturas?estado=sent');
  });

  it.each([
    '//evil.example',
    '///evil.example',
    'https://evil.example/app',
    'javascript:alert(1)',
    '/\\evil.example',
    '/\t/evil.example',
    '/..//evil.example',
    'app',
    '',
    42,
    null,
    undefined,
  ])('refuses %j as a destination', (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });

  it.each(['/app', '/facturas?estado=sent', '/e/PR-ABC234', '/pagar/123/oferta?q=a%2Fb'])(
    'accepts the internal path %j',
    (value) => {
      expect(safeReturnPath(value)).toBe(value);
    },
  );

  it('goes to the app when the destination points somewhere else', async () => {
    const router = renderAt({ pathname: '/entrar', state: { from: '//evil.example' } });
    await userEvent.click(screen.getByRole('button', { name: WALLET_BUTTON }));
    await at(router, '/app');
  });
});

describe('register with email, then join a wallet', () => {
  it('checks the form before calling anyone', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    renderAt('/registrarme');
    await fillRegister('short', 'different');
    expect(screen.getByText('Usa al menos 8 caracteres')).toBeInTheDocument();
    expect(screen.getByText('Las contraseñas no coinciden')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('creates the account, joins the wallet and returns to the destination', async () => {
    let link: { auth: string | null; body: unknown; storedSession: string | null } | null = null;
    server.use(
      supabaseToken('signup'),
      // Records the request, then lets the mock API answer it.
      http.post('*/v1/auth/link', async ({ request }) => {
        link = {
          auth: request.headers.get('authorization'),
          body: await request.clone().json(),
          // A reload at this moment must not find a session that is not joined yet.
          storedSession: sessionStorage.getItem('pronto.session'),
        };
        return undefined;
      }),
    );
    const router = renderAt({ pathname: '/registrarme', state: { from: '/facturas' } });
    await fillRegister();
    await at(router, '/conectar-billetera');
    // The location changes before the new screen is painted.
    const confirm = await screen.findByRole('button', { name: 'Conectar y firmar' });
    expect(screen.getByRole('main')).toHaveTextContent(EMAIL);
    expect(screen.getByRole('main')).toHaveTextContent(/unida a una billetera/);
    expect(screen.getByText('¿Cómo creo mi billetera Varial?')).toBeInTheDocument();
    expect(sessionStore.get()).toBeNull();
    expect(storedText()).not.toContain(SECRET);

    await userEvent.click(confirm);
    await at(router, '/facturas');
    expect(link).toEqual({
      auth: expect.stringMatching(new RegExp(`^Bearer mock\\.${SUPPLIER_ADDRESS}\\.`)),
      body: { accessToken: TOKEN },
      storedSession: null,
    });
    expect(sessionStore.get()?.address).toBe(SUPPLIER_ADDRESS);
    expect(mocks.setWalletKind).toHaveBeenCalledWith('kit');
    expect(pendingIdentity.load()).toBeNull();
    expect(storedText()).not.toContain(TOKEN);
  });

  it('a new wallet is joined and then registers its company', async () => {
    selectMockAccount(NEW_ADDRESS);
    server.use(supabaseToken('signup'));
    const router = renderAt('/registrarme');
    await fillRegister();
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar y firmar' }));
    await at(router, '/registro');
  });

  it('says the email is taken, offers to log in and hides the server text', async () => {
    server.use(
      http.post(`${SUPABASE}/auth/v1/signup`, () =>
        HttpResponse.json(
          { error_code: 'user_already_exists', msg: 'RAW SERVER TEXT' },
          { status: 422 },
        ),
      ),
    );
    const router = renderAt('/registrarme');
    await fillRegister();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ese correo ya está registrado');
    expect(alert).not.toHaveTextContent('RAW');
    await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await at(router, '/iniciar-sesion');
  });

  it('retries a failed exchange without creating the account twice', async () => {
    let signups = 0;
    server.use(
      http.post(`${SUPABASE}/auth/v1/signup`, () => {
        signups += 1;
        return HttpResponse.json({ access_token: TOKEN });
      }),
      apiError('/auth/exchange', 'INTERNAL', 500),
    );
    const router = renderAt('/registrarme');
    await fillRegister();
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await at(router, '/conectar-billetera');
    expect(signups).toBe(1);
  });
});

describe('log in', () => {
  it('a linked email goes into its profile with a Pronto session for that wallet', async () => {
    server.use(supabaseToken('token'), linkedExchange(SUPPLIER_ADDRESS, companyFixture()));
    const router = renderAt('/iniciar-sesion');
    await fillLogin();
    await at(router, '/app');
    expect(sessionStore.get()).toMatchObject({
      address: SUPPLIER_ADDRESS,
      company: { code: 'PR-ABC234' },
    });
    expect(mocks.setWalletKind).toHaveBeenCalledWith('kit');
    expect(pendingIdentity.load()).toBeNull();
    expect(storedText()).not.toContain(TOKEN);
    expect(storedText()).not.toContain(SECRET);
  });

  it('a linked wallet without a company goes to the registration', async () => {
    server.use(supabaseToken('token'), linkedExchange(NEW_ADDRESS));
    const router = renderAt({ pathname: '/iniciar-sesion', state: { from: '/facturas' } });
    await fillLogin();
    await at(router, '/registro');
  });

  it('explains wrong credentials and links to the registration', async () => {
    server.use(
      http.post(`${SUPABASE}/auth/v1/token`, () =>
        HttpResponse.json({ error_code: 'invalid_credentials' }, { status: 400 }),
      ),
    );
    renderAt('/iniciar-sesion');
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos');
    expect(screen.getByRole('link', { name: 'Crear una cuenta' })).toHaveAttribute(
      'href',
      '/registrarme',
    );
    expect(sessionStore.get()).toBeNull();
  });
});

describe('a join that fails', () => {
  const waiting = () => pendingIdentity.save({ accessToken: TOKEN, email: EMAIL });
  const noSession = () => {
    expect(sessionStore.get()).toBeNull();
    expect(sessionStorage.getItem('pronto.session')).toBeNull();
    expect(mocks.disconnect).toHaveBeenCalled();
  };

  it('leaves no session behind and can be retried', async () => {
    waiting();
    server.use(apiError('/auth/link', 'WALLET_ALREADY_LINKED', 409));
    const router = renderAt('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar y firmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta billetera ya está unida a otro correo',
    );
    noSession();
    expect(pendingIdentity.load()).not.toBeNull();
    expect(router.state.location.pathname).toBe('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    await at(router, '/app');
  });

  it('sends an expired identity back to Entrar, whichever way it came in', async () => {
    waiting();
    server.use(apiError('/auth/link', 'IDENTITY_INVALID', 401));
    const router = renderAt('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar y firmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu inicio de sesión venció');
    noSession();
    expect(pendingIdentity.load()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Conectar y firmar' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Entrar de nuevo' }));
    await at(router, '/entrar');
  });

  it('drops an email that already belongs to another wallet', async () => {
    waiting();
    server.use(apiError('/auth/link', 'ACCOUNT_ALREADY_LINKED', 409));
    const router = renderAt('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar y firmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este correo ya está unido a otra billetera',
    );
    noSession();
    expect(pendingIdentity.load()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Volver a Entrar' }));
    await at(router, '/entrar');
  });

  it('shows a wallet error next to the button, without calling the link', async () => {
    waiting();
    const { WalletError } = await import('@/wallet/types');
    vi.spyOn(mockWallet, 'connect').mockRejectedValueOnce(new WalletError('rejected'));
    const spy = vi.spyOn(globalThis, 'fetch');
    const router = renderAt('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Conectar y firmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No autorizaste la solicitud');
    expect(spy).not.toHaveBeenCalled();
    expect(sessionStore.get()).toBeNull();
    expect(pendingIdentity.load()).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await at(router, '/app');
  });

  it('can be abandoned, which forgets the identity', async () => {
    waiting();
    const router = renderAt('/conectar-billetera');
    await userEvent.click(screen.getByRole('button', { name: 'Usar otra forma de entrar' }));
    await at(router, '/entrar');
    expect(pendingIdentity.load()).toBeNull();
  });

  it('has nothing to join without an identity', async () => {
    const router = renderAt('/conectar-billetera');
    await at(router, '/entrar');
  });
});

describe('Google', () => {
  it('says it is not activated yet instead of leaving the app', async () => {
    server.use(googleSettings(false));
    const redirect = vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    const router = renderAt('/entrar');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Google todavía no está activado');
    expect(redirect).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/entrar');
  });

  it('round trip: leaves, returns, cleans the address bar and reaches the destination', async () => {
    server.use(googleSettings(true), linkedExchange(SUPPLIER_ADDRESS, companyFixture()));
    const redirect = vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    renderAt({ pathname: '/entrar', state: { from: '/facturas?estado=sent' } });
    await userEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
    await waitFor(() => expect(redirect).toHaveBeenCalled());

    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}&token_type=bearer`);
    // StrictMode runs effects twice: the token must still be used exactly once.
    const router = renderAt('/acceso/google', { strict: true });
    await at(router, '/facturas?estado=sent');
    expect(window.location.hash).toBe('');
    expect(sessionStore.get()?.address).toBe(SUPPLIER_ADDRESS);
    expect(storedText()).not.toContain(TOKEN);
  });

  it('an unlinked Google identity goes on to join a wallet', async () => {
    server.use(googleSettings(true));
    vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    const { startGoogle } = await import('@/identity/google');
    await startGoogle(null);
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    const router = renderAt('/acceso/google');
    await at(router, '/conectar-billetera');
    expect(window.location.hash).toBe('');
    expect(pendingIdentity.load()?.accessToken).toBe(TOKEN);
  });

  it('retries the exchange after a failure, with the fragment already gone', async () => {
    server.use(googleSettings(true), apiError('/auth/exchange', 'INTERNAL', 500));
    vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    const { startGoogle } = await import('@/identity/google');
    await startGoogle(null);
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    const router = renderAt('/acceso/google');
    await screen.findByRole('alert');
    expect(window.location.hash).toBe('');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await at(router, '/conectar-billetera');
  });

  it('ignores a token from a link this tab never asked for', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    window.history.replaceState(null, '', `/acceso/google#access_token=${TOKEN}`);
    const router = renderAt('/acceso/google');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos completar el acceso con Google',
    );
    expect(window.location.hash).toBe('');
    expect(spy).not.toHaveBeenCalled();
    expect(pendingIdentity.load()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Volver a Entrar' }));
    await at(router, '/entrar');
  });
});

describe('Google switched off in this build (S2)', () => {
  beforeEach(() => {
    mocks.config.google = false;
  });

  it('offers no Google button and keeps the other ways in', () => {
    renderAt('/entrar');
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
    expect(screen.getByRole('main').textContent).not.toMatch(/Google/);
    expect(screen.getByRole('button', { name: WALLET_BUTTON })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Registrarme con correo' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('the return page drops the fragment and query and goes to Entrar without the token', async () => {
    // Even an attempt started by this tab is not honoured.
    server.use(googleSettings(true));
    vi.spyOn(browser, 'redirect').mockImplementation(() => undefined);
    const { startGoogle } = await import('@/identity/google');
    await startGoogle(null);
    window.history.replaceState(
      null,
      '',
      `/acceso/google?state=abc#access_token=${TOKEN}&token_type=bearer`,
    );
    const spy = vi.spyOn(globalThis, 'fetch');
    const router = renderAt('/acceso/google', { strict: true });
    await at(router, '/entrar');
    expect(window.location.pathname).toBe('/acceso/google');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    expect(spy).not.toHaveBeenCalled();
    expect(pendingIdentity.load()).toBeNull();
    expect(sessionStore.get()).toBeNull();
    expect(storedText()).not.toContain(TOKEN);
  });
});

describe('an installation without email or Google settings', () => {
  beforeEach(() => {
    mocks.config.url = '';
    mocks.config.key = '';
  });

  it('says so on Entrar and keeps the wallet working', () => {
    renderAt('/entrar');
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Registrarme con correo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled();
    expect(screen.getAllByText('No disponible en esta instalación.')).toHaveLength(3);
    expect(screen.getByRole('button', { name: WALLET_BUTTON })).toBeEnabled();
  });

  it.each(['/registrarme', '/iniciar-sesion'])('shows no form at %s', (path) => {
    renderAt(path);
    expect(screen.getByRole('main')).toHaveTextContent('No disponible en esta instalación');
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
  });
});

function companyFixture() {
  return {
    id: '0b0e7a52-2f4f-4a7c-9a0b-0f6c1a2b3c4d',
    code: 'PR-ABC234',
    legalName: 'Taller Norte SAC',
    ruc: '20100070970',
    sector: 'Metalmecánica',
    wallet: SUPPLIER_ADDRESS,
    fichaPublica: false,
    profile: 'both',
    createdAt: '2026-11-01T10:00:00Z',
  };
}
