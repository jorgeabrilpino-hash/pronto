import {
  Asset,
  BASE_FEE,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { NetworkError } from '@/api/errors';
import { env } from '@/lib/env';
import { parseMoney, toMoneyString } from '@/lib/money';
import { wallet } from '@/wallet';

/** Circle's USDC issuer on testnet. */
export const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';

/** Signs one transaction of `address`: the connected wallet, or a demo account's own key. */
export type Signer = (xdr: string, address: string) => Promise<string>;
const walletSigner: Signer = (xdr, address) => wallet.sign(xdr, address);

export interface Funds {
  xlm: string;
  /** null while the account has no USDC trustline ("Falta activar"). */
  usdc: string | null;
}

const mockFunds = new Map<string, Funds>();

/** Mock mode only: what a withdrawal does to the pretend balance. */
export function spendMockFunds(address: string, amount: bigint): void {
  const cur = mockFunds.get(address);
  if (cur?.usdc == null) return;
  mockFunds.set(address, { ...cur, usdc: toMoneyString(parseMoney(cur.usdc) - amount) });
}

function horizon(): Horizon.Server {
  return new Horizon.Server(HORIZON_URL);
}

const FRIENDBOT = 'https://friendbot.stellar.org';

export function isUnknownAccount(error: unknown): boolean {
  const e = error as { name?: string; response?: { status?: number } } | null;
  return e?.response?.status === 404 || e?.name === 'NotFoundError';
}

/** XLM for fees from the testnet faucet. Only the public address is sent. */
export async function fundWithFriendbot(address: string): Promise<void> {
  if (env.useMocks) return;
  let res: Response;
  try {
    res = await fetch(`${FRIENDBOT}/?addr=${encodeURIComponent(address)}`);
  } catch {
    throw new NetworkError();
  }
  // 400 is what Friendbot answers for an account that already exists.
  if (!res.ok && res.status !== 400) throw new NetworkError();
}

export async function getFunds(address: string): Promise<Funds> {
  if (env.useMocks) {
    return mockFunds.get(address) ?? { xlm: '10000', usdc: null };
  }
  const account = await horizon()
    .loadAccount(address)
    .catch((error: unknown) => {
      if (isUnknownAccount(error)) return null;
      throw error;
    });
  // A new wallet does not exist on testnet until someone funds it.
  if (account === null) return { xlm: '0', usdc: null };
  let xlm = '0';
  let usdc: string | null = null;
  for (const b of account.balances) {
    if (b.asset_type === 'native') xlm = b.balance;
    else if ('asset_code' in b && b.asset_code === 'USDC' && b.asset_issuer === USDC_ISSUER) {
      usdc = b.balance;
    }
  }
  return { xlm, usdc };
}

/** Adds the USDC trustline (a classic transaction signed by the wallet). */
export async function activateUsdc(address: string, sign: Signer = walletSigner): Promise<void> {
  if (env.useMocks) {
    const cur = mockFunds.get(address) ?? { xlm: '10000', usdc: null };
    mockFunds.set(address, { ...cur, usdc: '5000' });
    return;
  }
  const server = horizon();
  // A wallet testnet has never seen gets its XLM first (testnet only: Friendbot).
  const account = await server.loadAccount(address).catch(async (error: unknown) => {
    if (!isUnknownAccount(error) || env.networkPassphrase !== Networks.TESTNET) throw error;
    await fundWithFriendbot(address);
    return server.loadAccount(address);
  });
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: env.networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset('USDC', USDC_ISSUER) }))
    .setTimeout(180)
    .build();
  const signed = await sign(tx.toXDR(), address);
  await server.submitTransaction(TransactionBuilder.fromXDR(signed, env.networkPassphrase));
}

/** What one "test USDC" request delivers. */
export const TEST_USDC_AMOUNT = '200';
/** One request never spends more XLM than this, whatever the order book says. */
const MAX_SEND_XLM = parseMoney('2000');

export type TestUsdcFailure = 'not_testnet' | 'no_path' | 'too_expensive' | 'failed';

export class TestUsdcError extends Error {
  readonly kind: TestUsdcFailure;
  constructor(kind: TestUsdcFailure, cause?: unknown) {
    super(kind, { cause });
    this.name = 'TestUsdcError';
    this.kind = kind;
  }
}

/** The quoted XLM plus 5 percent of slippage, rounded up to the 7th decimal. */
export function sendMaxFor(quote: string): string {
  const max = (parseMoney(quote) * 105n + 99n) / 100n;
  if (max > MAX_SEND_XLM) throw new TestUsdcError('too_expensive');
  return toMoneyString(max);
}

/** Cheapest way to receive the test USDC paying with XLM on the testnet order book. */
async function cheapestPath(server: Horizon.Server, usdc: Asset) {
  const { records } = await server
    .strictReceivePaths([Asset.native()], usdc, TEST_USDC_AMOUNT)
    .call()
    .catch(() => {
      throw new NetworkError();
    });
  const [best] = records
    .filter((r) => r.source_asset_type === 'native')
    .sort((a, b) => (parseMoney(a.source_amount) < parseMoney(b.source_amount) ? -1 : 1));
  if (!best) throw new TestUsdcError('no_path');
  return {
    sendMax: sendMaxFor(best.source_amount),
    path: best.path.map((p) =>
      p.asset_type === 'native' ? Asset.native() : new Asset(p.asset_code, p.asset_issuer),
    ),
  };
}

/**
 * TESTNET only: buys test USDC with the account's own Friendbot XLM. The account pays
 * itself (the destination is always the signing address) with a capped XLM spend.
 * Resolves with the transaction hash, or null in mock mode.
 */
export async function getTestUsdc(
  address: string,
  sign: Signer = walletSigner,
): Promise<string | null> {
  if (env.networkPassphrase !== Networks.TESTNET) throw new TestUsdcError('not_testnet');

  if (env.useMocks) {
    if ((await getFunds(address)).usdc === null) await activateUsdc(address);
    const cur = await getFunds(address);
    const usdc = toMoneyString(parseMoney(cur.usdc ?? '0') + parseMoney(TEST_USDC_AMOUNT));
    mockFunds.set(address, { ...cur, usdc });
    return null;
  }

  const server = horizon();
  const usdc = new Asset('USDC', USDC_ISSUER);
  // Quote before signing anything: with no path there is nothing to ask the owner for.
  const { sendMax, path } = await cheapestPath(server, usdc);
  if ((await getFunds(address)).usdc === null) await activateUsdc(address, sign);

  const account = await server.loadAccount(address);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: env.networkPassphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax,
        destination: address,
        destAsset: usdc,
        destAmount: TEST_USDC_AMOUNT,
        path,
      }),
    )
    .setTimeout(180)
    .build();
  const signed = await sign(tx.toXDR(), address);
  try {
    const sent = await server.submitTransaction(
      TransactionBuilder.fromXDR(signed, env.networkPassphrase),
    );
    return sent.hash;
  } catch (cause) {
    throw new TestUsdcError('failed', cause);
  }
}
