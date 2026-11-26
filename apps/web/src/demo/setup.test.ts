// @vitest-environment node
import { CreateInvoiceRequestSchema } from '@pronto/shared';
import { HttpResponse, http } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withToken } from '@/api/client';
import { api } from '@/api/endpoints';
import { sessionStore } from '@/api/session';
import { activateUsdc, getFunds, getTestUsdc } from '@/chain/funds';
import { runOperation } from '@/chain/operation';
import { isValidRuc } from '@/lib/ruc';
import * as db from '@/mocks/db';
import { resetMockApi, server } from '@/mocks/server';
import { walletKind } from '@/wallet';
import { loadDemoKeys } from '@/wallet/demo';
import { DEMO_PROGRESS_STORAGE } from './progress';
import { activeDemoSession, enterDemo, prepareDemo, resetDemo } from './setup';

const { envMock } = vi.hoisted(() => ({
  envMock: {
    apiUrl: 'http://api.test',
    useMocks: true,
    rpcUrl: '',
    networkPassphrase: 'Test SDF Network ; September 2015',
    contractId: '',
    usdcSacId: '',
    assetCode: 'USDC',
  },
}));
vi.mock('@/lib/env', () => ({ env: envMock }));
vi.mock('@/chain/funds', async (orig) => {
  const real = await orig<typeof import('@/chain/funds')>();
  return {
    ...real,
    getFunds: vi.fn(real.getFunds),
    activateUsdc: vi.fn(real.activateUsdc),
    getTestUsdc: vi.fn(real.getTestUsdc),
  };
});
vi.mock('@/chain/operation', async (orig) => {
  const real = await orig<typeof import('@/chain/operation')>();
  return { ...real, runOperation: vi.fn(real.runOperation) };
});

const stored = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
});

let requests: string[] = [];
const count = (line: string) => requests.filter((r) => r === line).length;
const drafts = () => requests.filter((r) => /^POST .*\/offers\/draft$/.test(r)).length;

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  server.events.on('request:start', ({ request }) => {
    requests.push(`${request.method} ${new URL(request.url).pathname}`);
  });
});
beforeEach(() => {
  resetMockApi();
  stored.clear();
  resetDemo();
  requests = [];
  envMock.useMocks = true;
  envMock.networkPassphrase = 'Test SDF Network ; September 2015';
  vi.mocked(runOperation).mockClear();
  vi.mocked(getTestUsdc).mockClear();
  vi.mocked(activateUsdc).mockClear();
});
afterEach(() => {
  sessionStore.set(null);
  server.resetHandlers();
});
afterAll(() => {
  server.events.removeAllListeners();
  server.close();
});

async function sides(token: string) {
  return {
    sold: await withToken(token, () => api.invoices('supplier')),
    owed: await withToken(token, () => api.invoices('buyer')),
  };
}

const bearer = (request: Request) =>
  /^Bearer mock\.([A-Z2-7]+)\./.exec(request.headers.get('authorization') ?? '')?.[1] ?? null;

describe('testnet guard', () => {
  it('does nothing at all outside testnet: no keys, no requests, no signature', async () => {
    envMock.networkPassphrase = 'Public Global Stellar Network ; September 2015';
    await expect(prepareDemo()).rejects.toMatchObject({ kind: 'network' });
    expect(requests).toEqual([]);
    expect(loadDemoKeys()).toBeNull();
    expect(activateUsdc).not.toHaveBeenCalled();
    expect(runOperation).not.toHaveBeenCalled();
  });
});

// The mock chain sleeps like a real one: a full run takes a few seconds.
describe('one-tap demo', { timeout: 30_000 }, () => {
  it('seeds both sides and signs only me in, never the partner', async () => {
    const seen: Array<string | undefined> = [];
    const stop = sessionStore.subscribe(() => seen.push(sessionStore.get()?.address));
    const steps: string[] = [];

    const session = await prepareDemo((step) => steps.push(step));
    stop();

    const keys = loadDemoKeys();
    expect(steps).toEqual(['accounts', 'funds', 'companies', 'invoices', 'offer', 'enter']);
    expect(session.address).toBe(keys?.me.publicKey());
    // Preparing never touches the session store, so the partner can never end up in it.
    expect(seen).toEqual([]);
    expect(sessionStore.get()).toBeNull();

    expect(session.company?.legalName).toMatch(/^Demo /);
    expect(session.company?.profile).toBe('both');
    expect(isValidRuc(session.company?.ruc ?? '')).toBe(true);

    const { sold, owed } = await sides(session.token);
    expect(owed).toHaveLength(1);
    expect(owed[0]?.faceAmount).toBe('40');
    expect(owed[0]?.displayStatus).toBe('sent');
    expect(owed[0]?.supplier.legalName).toMatch(/^Socio Demo /);
    expect(owed[0]?.attachments.map((a) => a.kind)).toEqual(['xml']);
    expect(sold).toHaveLength(1);
    expect(sold[0]?.faceAmount).toBe('30');
    expect(sold[0]?.displayStatus).toBe('offer_open');
    expect(sold[0]?.offer?.discountBps).toBe(150);
    expect(sold[0]?.offer?.netAmount).toBe('29.55');
    expect(sold[0]?.offer?.txCreate).toMatch(/^[0-9a-f]{64}$/);

    // The partner reserves with the partner account, collecting to my account.
    const call = vi.mocked(runOperation).mock.calls[0]?.[0];
    expect(call).toMatchObject({
      kind: 'create',
      address: keys?.partner.publicKey(),
      buyer: keys?.partner.publicKey(),
      supplier: keys?.me.publicKey(),
      face: 300_000_000n,
      net: 295_500_000n,
    });
    expect(vi.mocked(activateUsdc).mock.calls.map((c) => c[0])).toEqual([
      keys?.me.publicKey(),
      keys?.partner.publicKey(),
    ]);
    expect(count('POST /v1/companies')).toBe(2);
    expect(count('POST /v1/invoices')).toBe(2);
    expect(drafts()).toBe(1);
  });

  it('never writes a secret key into the progress or the session', async () => {
    const session = await prepareDemo();
    const secrets = [loadDemoKeys()?.me.secret(), loadDemoKeys()?.partner.secret()];
    for (const secret of secrets) {
      expect(stored.get(DEMO_PROGRESS_STORAGE)).not.toContain(secret);
      expect(JSON.stringify(session)).not.toContain(secret);
    }
  });

  it('buys test USDC only for an account that has too little', async () => {
    vi.mocked(getFunds).mockImplementation(async () => ({ xlm: '10000', usdc: '0.0000000' }));
    vi.mocked(getTestUsdc).mockResolvedValue(null);
    await prepareDemo();
    const keys = loadDemoKeys();
    expect(vi.mocked(getTestUsdc).mock.calls.map((c) => c[0])).toEqual([
      keys?.me.publicKey(),
      keys?.partner.publicKey(),
    ]);
    const real = await vi.importActual<typeof import('@/chain/funds')>('@/chain/funds');
    vi.mocked(getFunds).mockImplementation(real.getFunds);
    vi.mocked(getTestUsdc).mockImplementation(real.getTestUsdc);
  });

  it('a finished demo only signs in again', async () => {
    const first = await prepareDemo();
    requests = [];
    vi.mocked(runOperation).mockClear();
    vi.mocked(activateUsdc).mockClear();

    const again = await prepareDemo();

    expect(again.address).toBe(first.address);
    expect(again.company?.id).toBe(first.company?.id);
    expect(requests).toEqual(['POST /v1/auth/challenge', 'POST /v1/auth/verify']);
    expect(runOperation).not.toHaveBeenCalled();
    expect(activateUsdc).not.toHaveBeenCalled();
  });

  it('enters as a demo wallet with my session', async () => {
    const session = await prepareDemo();
    expect(activeDemoSession(session)).toBe(false);
    enterDemo(session);
    expect(walletKind()).toBe('demo');
    expect(sessionStore.get()).toEqual(session);
    expect(activeDemoSession(sessionStore.get())).toBe(true);
  });

  it('two starts at once share one run', async () => {
    const [a, b] = await Promise.all([prepareDemo(), prepareDemo()]);
    expect(a.address).toBe(b.address);
    expect(count('POST /v1/companies')).toBe(2);
    expect(count('POST /v1/invoices')).toBe(2);
    expect(runOperation).toHaveBeenCalledTimes(1);
  });

  it('restarting makes new accounts', async () => {
    const first = await prepareDemo();
    resetDemo();
    expect(activeDemoSession(first)).toBe(false);
    const second = await prepareDemo();
    expect(second.address).not.toBe(first.address);
  });

  it('seeds again when the server no longer knows a finished demo', async () => {
    const first = await prepareDemo();
    resetMockApi();
    const again = await prepareDemo();
    expect(again.address).toBe(first.address);
    expect((await sides(again.token)).sold[0]?.displayStatus).toBe('offer_open');
  });
});

describe('resuming after a network failure', { timeout: 30_000 }, () => {
  it('does not register twice when the answer to a registration is lost', async () => {
    server.use(
      http.post(
        '*/v1/companies',
        async ({ request }) => {
          db.registerCompany(bearer(request), (await request.json()) as never);
          return HttpResponse.error();
        },
        { once: true },
      ),
    );
    await expect(prepareDemo()).rejects.toMatchObject({ name: 'NetworkError' });
    const session = await prepareDemo();
    expect(session.company?.legalName).toMatch(/^Demo /);
    // Mine (answer lost) and the partner's: never a second one for me.
    expect(count('POST /v1/companies')).toBe(2);
  });

  it('does not send an invoice twice when the answer is lost', async () => {
    server.use(
      http.post(
        '*/v1/invoices',
        async ({ request }) => {
          db.sendInvoice(bearer(request), CreateInvoiceRequestSchema.parse(await request.json()));
          return HttpResponse.error();
        },
        { once: true },
      ),
    );
    await expect(prepareDemo()).rejects.toMatchObject({ name: 'NetworkError' });
    const session = await prepareDemo();
    const { sold, owed } = await sides(session.token);
    expect(owed).toHaveLength(1);
    expect(sold).toHaveLength(1);
    expect(count('POST /v1/invoices')).toBe(2);
  });

  it('keeps the same offer when the answer to the draft is lost', async () => {
    let lost = '';
    server.use(
      http.post(
        '*/v1/invoices/:id/offers/draft',
        async ({ request, params }) => {
          lost = db.draftOffer(bearer(request), String(params.id), {
            discountBps: 150,
            validityDays: 7,
          }).offerIdHex;
          return HttpResponse.error();
        },
        { once: true },
      ),
    );
    await expect(prepareDemo()).rejects.toMatchObject({ name: 'NetworkError' });
    const session = await prepareDemo();
    expect(drafts()).toBe(1);
    expect((await sides(session.token)).sold[0]?.offer?.offerIdHex).toBe(lost);
  });

  it('does not submit the reservation again when only the reconcile failed', async () => {
    server.use(http.post('*/v1/offers/:id/reconcile', () => HttpResponse.error(), { once: true }));
    await expect(prepareDemo()).rejects.toMatchObject({ name: 'NetworkError' });
    expect(runOperation).toHaveBeenCalledTimes(1);

    const session = await prepareDemo();

    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(drafts()).toBe(1);
    expect((await sides(session.token)).sold[0]?.displayStatus).toBe('offer_open');
  });

  it('keeps the hash of a sent reservation as evidence for later reconciles', async () => {
    const hash = 'cd'.repeat(32);
    const sent: Array<string | undefined> = [];
    server.events.on('request:start', async ({ request }) => {
      if (!request.url.endsWith('/reconcile')) return;
      sent.push(((await request.clone().json()) as { txHash?: string }).txHash);
    });
    vi.mocked(runOperation)
      .mockImplementationOnce(async (_params, onStep) => {
        onStep('confirm', hash);
        throw new Error('did not confirm in time');
      })
      .mockRejectedValueOnce(new Error('the offer id already exists'));
    await expect(prepareDemo()).rejects.toThrow('did not confirm in time');
    await expect(prepareDemo()).rejects.toThrow('the offer id already exists');
    // After the first failure, before the retry, and after the retry fails.
    await vi.waitFor(() => expect(sent).toEqual([hash, hash, hash]));
  });

  it('a reservation of unknown result is retried with the same offer id only', async () => {
    vi.mocked(runOperation).mockRejectedValueOnce(new Error('connection lost while sending'));
    await expect(prepareDemo()).rejects.toThrow('connection lost while sending');
    await prepareDemo();
    const ids = vi.mocked(runOperation).mock.calls.map((c) => c[0].offerIdHex);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(drafts()).toBe(1);
  });
});
