// @vitest-environment node
import {
  Account,
  Asset,
  Horizon,
  Keypair,
  Networks,
  type Operation,
  type Transaction,
} from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError } from '@/api/errors';
import { WalletError } from '@/wallet/types';
import {
  activateUsdc,
  getFunds,
  getTestUsdc,
  sendMaxFor,
  TestUsdcError,
  USDC_ISSUER,
} from './funds';

const { envMock, sign } = vi.hoisted(() => ({
  envMock: { useMocks: false, networkPassphrase: 'Test SDF Network ; September 2015' },
  sign: vi.fn(async (xdr: string, _address: string) => xdr),
}));
vi.mock('@/lib/env', () => ({ env: envMock }));
vi.mock('@/wallet', () => ({ wallet: { sign } }));

const address = Keypair.random().publicKey();
const EURC_ISSUER = Keypair.random().publicKey();

const server = Horizon.Server.prototype;
let trustline = true;
let paths: Array<{ source_asset_type: string; source_amount: string; path: unknown[] }> = [];

function spies() {
  const load = vi.spyOn(server, 'loadAccount').mockImplementation(async () => {
    const balances = [
      { asset_type: 'native', balance: '10000.0000000' },
      ...(trustline
        ? [
            {
              asset_type: 'credit_alphanum4',
              asset_code: 'USDC',
              asset_issuer: USDC_ISSUER,
              balance: '0.0000000',
            },
          ]
        : []),
    ];
    return Object.assign(new Account(address, '1'), { balances }) as never;
  });
  const quote = vi
    .spyOn(server, 'strictReceivePaths')
    .mockImplementation(() => ({ call: async () => ({ records: paths }) }) as never);
  const submit = vi.spyOn(server, 'submitTransaction').mockImplementation(async (tx) => {
    const op = (tx as Transaction).operations[0];
    if (op?.type === 'changeTrust') trustline = true;
    return { hash: 'abc123' } as never;
  });
  return { load, quote, submit };
}

let horizon: ReturnType<typeof spies>;

const submitted = (n: number) => horizon.submit.mock.calls[n]?.[0] as Transaction;

beforeEach(() => {
  envMock.useMocks = false;
  envMock.networkPassphrase = Networks.TESTNET;
  trustline = true;
  paths = [{ source_asset_type: 'native', source_amount: '100.0000001', path: [] }];
  sign.mockClear();
  sign.mockImplementation(async (xdr) => xdr);
  horizon = spies();
});
afterEach(() => vi.restoreAllMocks());

describe('a wallet that testnet has never seen', () => {
  const notFound = () => Object.assign(new Error('Not Found'), { response: { status: 404 } });

  it('shows zero XLM and no USDC instead of failing', async () => {
    horizon.load.mockRejectedValueOnce(notFound());
    await expect(getFunds(address)).resolves.toEqual({ xlm: '0', usdc: null });
  });

  it('other Horizon failures are still errors', async () => {
    horizon.load.mockRejectedValueOnce(new Error('boom'));
    await expect(getFunds(address)).rejects.toThrow('boom');
  });

  it('gets its XLM from Friendbot before activating USDC', async () => {
    trustline = false;
    horizon.load.mockRejectedValueOnce(notFound());
    const friendbot = vi.fn(async (_url: string) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', friendbot);
    await activateUsdc(address);
    expect(friendbot).toHaveBeenCalledTimes(1);
    expect(String(friendbot.mock.calls[0]?.[0])).toBe(
      `https://friendbot.stellar.org/?addr=${address}`,
    );
    expect(submitted(0).operations[0]?.type).toBe('changeTrust');
    vi.unstubAllGlobals();
  });
});

describe('sendMaxFor', () => {
  it('adds 5 percent with 7-decimal bigint math, rounding up', () => {
    expect(sendMaxFor('1')).toBe('1.05');
    expect(sendMaxFor('100.0000001')).toBe('105.0000002');
    expect(sendMaxFor('0.0000001')).toBe('0.0000002');
  });

  it('refuses to spend more than 2000 XLM', () => {
    // Exactly at the cap is allowed; one stroop of quote more is not.
    expect(sendMaxFor('1904.7619047')).toBe('2000');
    expect(() => sendMaxFor('1904.7619048')).toThrow(
      expect.objectContaining({ name: 'TestUsdcError', kind: 'too_expensive' }),
    );
  });
});

describe('getTestUsdc', () => {
  it('refuses outside testnet before touching the network or the wallet', async () => {
    envMock.networkPassphrase = Networks.PUBLIC;
    await expect(getTestUsdc(address)).rejects.toMatchObject({ kind: 'not_testnet' });
    expect(horizon.load).not.toHaveBeenCalled();
    expect(horizon.quote).not.toHaveBeenCalled();
    expect(horizon.submit).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('keeps the same guard in mock mode', async () => {
    envMock.useMocks = true;
    envMock.networkPassphrase = Networks.PUBLIC;
    await expect(getTestUsdc(address)).rejects.toBeInstanceOf(TestUsdcError);
  });

  it('buys 200 USDC to the signing address through the cheapest path', async () => {
    paths = [
      { source_asset_type: 'native', source_amount: '900.0000000', path: [] },
      {
        source_asset_type: 'native',
        source_amount: '100.0000001',
        path: [{ asset_type: 'credit_alphanum4', asset_code: 'EURC', asset_issuer: EURC_ISSUER }],
      },
    ];
    await expect(getTestUsdc(address)).resolves.toBe('abc123');

    const [sources, asset, amount] = horizon.quote.mock.calls[0] ?? [];
    expect(sources).toEqual([Asset.native()]);
    expect(asset).toEqual(new Asset('USDC', USDC_ISSUER));
    expect(amount).toBe('200');

    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls[0]?.[1]).toBe(address);
    const tx = submitted(0);
    expect(tx.source).toBe(address);
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    expect(tx.operations).toHaveLength(1);
    const op = tx.operations[0] as Operation.PathPaymentStrictReceive;
    expect(op.type).toBe('pathPaymentStrictReceive');
    expect(op.destination).toBe(address);
    expect(op.sendAsset.isNative()).toBe(true);
    expect(op.sendMax).toBe('105.0000002');
    expect(op.destAmount).toBe('200.0000000');
    expect(op.destAsset).toEqual(new Asset('USDC', USDC_ISSUER));
    expect(op.path).toEqual([new Asset('EURC', EURC_ISSUER)]);
  });

  it('activates USDC first when the trustline is missing', async () => {
    trustline = false;
    await getTestUsdc(address);
    expect(horizon.submit).toHaveBeenCalledTimes(2);
    expect(submitted(0).operations[0]?.type).toBe('changeTrust');
    expect(submitted(1).operations[0]?.type).toBe('pathPaymentStrictReceive');
  });

  it('says there is no path, without signing anything', async () => {
    trustline = false;
    paths = [];
    await expect(getTestUsdc(address)).rejects.toMatchObject({
      name: 'TestUsdcError',
      kind: 'no_path',
    });
    expect(sign).not.toHaveBeenCalled();
    expect(horizon.submit).not.toHaveBeenCalled();
  });

  it('never signs when the quote is above the cap', async () => {
    paths = [{ source_asset_type: 'native', source_amount: '5000.0000000', path: [] }];
    await expect(getTestUsdc(address)).rejects.toMatchObject({ kind: 'too_expensive' });
    expect(sign).not.toHaveBeenCalled();
  });

  it('reports an unreachable Horizon as a network error', async () => {
    horizon.quote.mockImplementation(
      () =>
        ({
          call: async () => {
            throw new Error('fetch failed');
          },
        }) as never,
    );
    await expect(getTestUsdc(address)).rejects.toBeInstanceOf(NetworkError);
    expect(sign).not.toHaveBeenCalled();
  });

  it('reports a refused payment as failed', async () => {
    horizon.submit.mockRejectedValue(new Error('op_over_source_max'));
    await expect(getTestUsdc(address)).rejects.toMatchObject({ kind: 'failed' });
  });

  it('keeps the wallet error when the signature is rejected', async () => {
    sign.mockRejectedValue(new WalletError('rejected'));
    await expect(getTestUsdc(address)).rejects.toBeInstanceOf(WalletError);
    expect(horizon.submit).not.toHaveBeenCalled();
  });

  it('signs with the signer it is given instead of the connected wallet', async () => {
    trustline = false;
    const other = vi.fn(async (xdr: string, _address: string) => xdr);
    await getTestUsdc(address, other);
    expect(other.mock.calls.map((c) => c[1])).toEqual([address, address]);
    expect(sign).not.toHaveBeenCalled();

    trustline = false;
    other.mockClear();
    await activateUsdc(address, other);
    expect(other).toHaveBeenCalledTimes(1);
    expect(sign).not.toHaveBeenCalled();
  });

  it('adds 200 to the mock balance in mock mode', async () => {
    envMock.useMocks = true;
    await getTestUsdc(address);
    const first = (await getFunds(address)).usdc;
    expect(first).toBe('5200');
    await getTestUsdc(address);
    expect((await getFunds(address)).usdc).toBe('5400');
    expect(horizon.quote).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });
});
