// @vitest-environment node
import {
  Account,
  AccountRequiresMemoError,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  type Operation,
  type Transaction,
} from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError } from '@/api/errors';
import { WalletError } from '@/wallet/types';
import { getFunds, USDC_ISSUER } from './funds';
import { assertCanReceive, checkSend, sendUsdc, unconfirmedSend } from './send';

const { envMock, sign } = vi.hoisted(() => ({
  envMock: { useMocks: false, networkPassphrase: 'Test SDF Network ; September 2015' },
  sign: vi.fn(async (xdr: string, _address: string) => xdr),
}));
vi.mock('@/lib/env', () => ({ env: envMock }));
vi.mock('@/wallet', () => ({ wallet: { sign } }));

const from = Keypair.random().publicKey();
const to = Keypair.random().publicKey();

interface FakeAccount {
  usdc: string | null;
  issuer?: string;
  memoRequired?: boolean;
}
let accounts: Map<string, FakeAccount>;

const notFound = () => Object.assign(new Error('Not Found'), { response: { status: 404 } });

function spies() {
  const load = vi
    .spyOn(Horizon.Server.prototype, 'loadAccount')
    .mockImplementation(async (address) => {
      const found = accounts.get(address);
      if (!found) throw notFound();
      const balances = [
        { asset_type: 'native', balance: '100.0000000' },
        ...(found.usdc === null
          ? []
          : [
              {
                asset_type: 'credit_alphanum4',
                asset_code: 'USDC',
                asset_issuer: found.issuer ?? USDC_ISSUER,
                balance: found.usdc,
              },
            ]),
      ];
      const data_attr: Record<string, string> = found.memoRequired
        ? { 'config.memo_required': 'MQ==' }
        : {};
      return Object.assign(new Account(address, '1'), { balances, data_attr }) as never;
    });
  const submit = vi.spyOn(Horizon.Server.prototype, 'submitTransaction').mockImplementation(
    async (tx) =>
      ({
        successful: true,
        hash: Buffer.from((tx as Transaction).hash()).toString('hex'),
      }) as never,
  );
  return { load, submit };
}

let horizon: ReturnType<typeof spies>;
const submitted = () => horizon.submit.mock.calls[0]?.[0] as Transaction;
const send = (amount = '12.5') => sendUsdc({ from, to, amount });

beforeEach(() => {
  envMock.useMocks = false;
  envMock.networkPassphrase = Networks.TESTNET;
  accounts = new Map([
    [from, { usdc: '120.5000000' }],
    [to, { usdc: '0.0000000' }],
  ]);
  sign.mockClear();
  sign.mockImplementation(async (xdr) => xdr);
  horizon = spies();
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
});
afterEach(() => {
  unconfirmedSend.clear(from);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The browser storage of this node environment. */
let storage: Map<string, string>;

describe('checkSend', () => {
  const base = { from, destination: to, amount: '12.5', balance: '120.5000000' };

  it('accepts a valid withdrawal, with a comma or a dot', () => {
    expect(checkSend(base)).toEqual({
      ok: true,
      destination: to,
      units: 125_000_000n,
      amount: '12.5',
    });
    expect(checkSend({ ...base, amount: ' 12,50 ', destination: ` ${to} ` })).toMatchObject({
      ok: true,
      destination: to,
      amount: '12.5',
    });
  });

  it('refuses an address with a wrong checksum, a muxed one or a secret key', () => {
    const last = to.at(-1) === 'A' ? 'B' : 'A';
    for (const destination of [
      '',
      'GABC',
      `${to.slice(0, -1)}${last}`,
      `M${to.slice(1)}`,
      Keypair.random().secret(),
    ]) {
      expect(checkSend({ ...base, destination })).toMatchObject({
        ok: false,
        destination: 'bad_address',
      });
    }
  });

  it.each(['1,000', '1.000', '12.500', '120,000', ' 1.000 ', '0,125'])(
    'refuses %j: the separator could mean thousands or decimals',
    (amount) => {
      expect(checkSend({ ...base, amount })).toMatchObject({
        ok: false,
        amount: 'ambiguous_amount',
      });
    },
  );

  it.each([
    ['100', '100'],
    ['1,0000', '1'],
    ['1.00', '1'],
    ['0.1250', '0.125'],
    ['1,5', '1.5'],
  ])('reads the unambiguous amount %j as %s', (amount, canonical) => {
    expect(checkSend({ ...base, amount })).toMatchObject({ ok: true, amount: canonical });
  });

  it('submits a canonical amount with 3 decimals that came from the check', async () => {
    // `checkSend` answers "0.125": sendUsdc must not call that ambiguous again.
    await expect(send('0.125')).resolves.toMatch(/^[0-9a-f]{64}$/);
    expect((submitted().operations[0] as Operation.Payment).amount).toBe('0.1250000');
  });

  it('refuses sending to yourself', () => {
    expect(checkSend({ ...base, destination: from })).toMatchObject({
      ok: false,
      destination: 'self',
    });
  });

  it.each([
    ['', 'bad_amount'],
    ['abc', 'bad_amount'],
    ['-1', 'bad_amount'],
    ['1e3', 'bad_amount'],
    ['1,000.5', 'bad_amount'],
    ['1.00000001', 'bad_amount'],
    ['0', 'zero'],
    ['0.0000000', 'zero'],
    ['120.5000001', 'over_balance'],
  ])('refuses the amount %j (%s)', (amount, problem) => {
    expect(checkSend({ ...base, amount })).toMatchObject({ ok: false, amount: problem });
  });

  it('allows the whole balance, and compares with bigint precision', () => {
    expect(checkSend({ ...base, amount: '120.5' })).toMatchObject({ ok: true });
    const balance = '900719925474.0993000';
    expect(checkSend({ ...base, balance, amount: '900719925474.0993001' })).toMatchObject({
      ok: false,
      amount: 'over_balance',
    });
  });
});

describe('assertCanReceive', () => {
  it('passes for an account with the USDC trustline', async () => {
    await expect(assertCanReceive(to)).resolves.toBeUndefined();
  });

  it.each([
    ['no_account', undefined],
    ['no_trustline', { usdc: null }],
    ['no_trustline', { usdc: '5.0000000', issuer: Keypair.random().publicKey() }],
    ['needs_memo', { usdc: '5.0000000', memoRequired: true }],
  ])('says %s', async (kind, account) => {
    if (account) accounts.set(to, account);
    else accounts.delete(to);
    await expect(assertCanReceive(to)).rejects.toMatchObject({ name: 'SendError', kind });
  });

  it('reports an unreachable Horizon as a network error', async () => {
    horizon.load.mockRejectedValue(new Error('fetch failed'));
    await expect(assertCanReceive(to)).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('sendUsdc', () => {
  it('signs and submits one classic payment with the exact amount', async () => {
    const before = Math.floor(Date.now() / 1000);
    const hash = await send('12.5000001');

    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls[0]?.[1]).toBe(from);
    expect(horizon.submit).toHaveBeenCalledTimes(1);
    const tx = submitted();
    expect(tx.source).toBe(from);
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    expect(tx.fee).toBe(BASE_FEE);
    expect(tx.memo.type).toBe('none');
    const timeout = Number(tx.timeBounds?.maxTime) - before;
    expect(timeout).toBeGreaterThanOrEqual(180);
    expect(timeout).toBeLessThanOrEqual(182);
    expect(tx.operations).toHaveLength(1);
    const op = tx.operations[0] as Operation.Payment;
    expect(op.type).toBe('payment');
    expect(op.destination).toBe(to);
    expect(op.amount).toBe('12.5000001');
    expect(op.asset).toEqual(new Asset('USDC', USDC_ISSUER));
    expect(hash).toBe(Buffer.from(tx.hash()).toString('hex'));
  });

  it('refuses outside testnet before touching the network or the wallet', async () => {
    envMock.networkPassphrase = Networks.PUBLIC;
    await expect(send()).rejects.toMatchObject({ kind: 'not_testnet' });
    expect(horizon.load).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('never signs an invalid withdrawal', async () => {
    await expect(sendUsdc({ from, to: from, amount: '1' })).rejects.toMatchObject({
      kind: 'invalid',
    });
    await expect(send('500')).rejects.toMatchObject({ kind: 'over_balance' });
    accounts.set(to, { usdc: null });
    await expect(send()).rejects.toMatchObject({ kind: 'no_trustline' });
    expect(sign).not.toHaveBeenCalled();
    expect(horizon.submit).not.toHaveBeenCalled();
  });

  it('keeps the wallet error when the signature is rejected', async () => {
    sign.mockRejectedValue(new WalletError('rejected'));
    await expect(send()).rejects.toBeInstanceOf(WalletError);
    expect(horizon.submit).not.toHaveBeenCalled();
  });

  const refused = (transaction: string, operations?: string[]) =>
    Object.assign(new Error('refused'), {
      response: { status: 400, data: { extras: { result_codes: { transaction, operations } } } },
    });

  it.each([
    ['over_balance', refused('tx_failed', ['op_underfunded'])],
    ['no_trustline', refused('tx_failed', ['op_no_trust'])],
    ['no_fee', refused('tx_insufficient_balance')],
    ['rejected', refused('tx_bad_seq')],
    ['needs_memo', new AccountRequiresMemoError('memo', to, 0)],
  ])('a definitive refusal is %s', async (kind, error) => {
    horizon.submit.mockRejectedValue(error);
    await expect(send()).rejects.toMatchObject({ name: 'SendError', kind });
    expect(horizon.submit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a gateway timeout', Object.assign(new Error('timeout'), { response: { status: 504 } })],
    ['a lost connection', new Error('Network Error')],
    ['a 400 without result codes', Object.assign(new Error('bad'), { response: { status: 400 } })],
  ])('%s leaves the result unknown, with the hash, and is never resent', async (_, error) => {
    horizon.submit.mockRejectedValue(error);
    const failure = await send().then(
      () => null,
      (e: unknown) => e,
    );
    expect(failure).toMatchObject({ name: 'SendError', kind: 'unknown' });
    expect((failure as { txHash: string }).txHash).toBe(
      Buffer.from(submitted().hash()).toString('hex'),
    );
    expect(horizon.submit).toHaveBeenCalledTimes(1);
  });

  it('notes the send before submitting, so a reload mid way keeps the doubt', async () => {
    let during: unknown;
    horizon.submit.mockImplementation(async () => {
      during = unconfirmedSend.load(from);
      return { successful: true } as never;
    });
    await send('12.5');
    expect(during).toMatchObject({
      destination: to,
      amount: '12.5',
      txHash: Buffer.from(submitted().hash()).toString('hex'),
    });
    expect(unconfirmedSend.load(from)).toBeNull();
  });

  it('keeps the note of an unknown result and drops it after a definitive refusal', async () => {
    horizon.submit.mockRejectedValueOnce(new Error('Network Error'));
    await expect(send('12.5')).rejects.toMatchObject({ kind: 'unknown' });
    expect(storage.get(`pronto.send.unconfirmed.${from}`)).toContain(to);
    expect(unconfirmedSend.load(from)?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // Another sender has its own note.
    expect(unconfirmedSend.load(to)).toBeNull();

    unconfirmedSend.clear(from);
    horizon.submit.mockRejectedValueOnce(refused('tx_bad_seq'));
    await expect(send('12.5')).rejects.toMatchObject({ kind: 'rejected' });
    expect(unconfirmedSend.load(from)).toBeNull();
  });

  it('writes no note when the signature never happens', async () => {
    sign.mockRejectedValue(new WalletError('rejected'));
    await expect(send()).rejects.toBeInstanceOf(WalletError);
    expect(unconfirmedSend.load(from)).toBeNull();
  });

  it('a broken storage never breaks a send, and the note lasts while the page does', async () => {
    const broken = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: broken, setItem: broken, removeItem: broken });
    horizon.submit.mockRejectedValueOnce(new Error('Network Error'));
    await expect(send('12.5')).rejects.toMatchObject({ kind: 'unknown' });
    expect(unconfirmedSend.load(from)).toMatchObject({ destination: to, amount: '12.5' });
    unconfirmedSend.clear(from);
    expect(unconfirmedSend.load(from)).toBeNull();
    await expect(send('12.5')).resolves.toMatch(/^[0-9a-f]{64}$/);
  });

  it('an unreadable note still counts as a send to check', () => {
    storage.set(`pronto.send.unconfirmed.${from}`, '{not json');
    expect(unconfirmedSend.load(from)).toEqual({
      destination: '',
      amount: '',
      txHash: null,
      at: '',
    });
  });

  it('moves only mock money in mock mode, without signing', async () => {
    envMock.useMocks = true;
    const { activateUsdc } = await import('./funds');
    await activateUsdc(from);
    await expect(send('10')).resolves.toBeNull();
    expect((await getFunds(from)).usdc).toBe('4990');
    expect(sign).not.toHaveBeenCalled();
    expect(horizon.load).not.toHaveBeenCalled();
  });
});
