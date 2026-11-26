import {
  AccountRequiresMemoError,
  Asset,
  BASE_FEE,
  Horizon,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { NetworkError } from '@/api/errors';
import { env } from '@/lib/env';
import { parseMoney, toMoneyString } from '@/lib/money';
import { wallet } from '@/wallet';
import { getFunds, isUnknownAccount, type Signer, spendMockFunds, USDC_ISSUER } from './funds';

/** A USDC withdrawal: one classic payment on TESTNET, never submitted twice. */
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
/** SEP-29: base64 of "1" in the account's data entry. */
const MEMO_REQUIRED = 'MQ==';

export type SendProblem = 'bad_address' | 'self' | 'bad_amount' | 'zero' | 'over_balance';

export type SendCheck =
  | { ok: true; destination: string; units: bigint; amount: string }
  | { ok: false; destination?: SendProblem; amount?: SendProblem };

/** `unknown` is the only kind where the money may have moved. */
export type SendFailure =
  | 'not_testnet'
  | 'invalid'
  | 'no_account'
  | 'no_trustline'
  | 'needs_memo'
  | 'over_balance'
  | 'no_fee'
  | 'rejected'
  | 'unknown';

export class SendError extends Error {
  readonly kind: SendFailure;
  readonly txHash: string | undefined;
  constructor(kind: SendFailure, txHash?: string) {
    super(kind);
    this.name = 'SendError';
    this.kind = kind;
    this.txHash = txHash;
  }
}

/** A comma or a dot for decimals, at most 7 of them. null when it is not an amount. */
function toUnits(text: string): bigint | null {
  try {
    return parseMoney(text.trim().replace(',', '.'));
  } catch {
    return null;
  }
}

function destinationProblem(from: string, to: string): SendProblem | undefined {
  // Checks the checksum: only a plain G address, never a muxed one.
  if (!StrKey.isValidEd25519PublicKey(to)) return 'bad_address';
  return to === from ? 'self' : undefined;
}

function amountProblem(units: bigint, balance: bigint | null): SendProblem | undefined {
  if (units <= 0n) return 'zero';
  return balance !== null && units > balance ? 'over_balance' : undefined;
}

/** Everything that can be checked without the network. */
export function checkSend(input: {
  from: string;
  destination: string;
  amount: string;
  balance: string;
}): SendCheck {
  const destination = input.destination.trim();
  const units = toUnits(input.amount);
  const badDestination = destinationProblem(input.from, destination);
  const badAmount = units === null ? 'bad_amount' : amountProblem(units, parseMoney(input.balance));
  if (units === null || badDestination || badAmount) {
    return {
      ok: false,
      ...(badDestination ? { destination: badDestination } : {}),
      ...(badAmount ? { amount: badAmount } : {}),
    };
  }
  return { ok: true, destination, units, amount: toMoneyString(units) };
}

const usdcAsset = () => new Asset('USDC', USDC_ISSUER);
const horizon = () => new Horizon.Server(HORIZON_URL);

/** The destination exists, holds a USDC trustline and does not require a memo. */
export async function assertCanReceive(destination: string): Promise<void> {
  if (env.useMocks) return;
  const account = await horizon()
    .loadAccount(destination)
    .catch((error: unknown) => {
      if (isUnknownAccount(error)) throw new SendError('no_account');
      throw new NetworkError();
    });
  const trusts = account.balances.some(
    (b) => 'asset_code' in b && b.asset_code === 'USDC' && b.asset_issuer === USDC_ISSUER,
  );
  if (!trusts) throw new SendError('no_trustline');
  if (account.data_attr?.['config.memo_required'] === MEMO_REQUIRED) {
    throw new SendError('needs_memo');
  }
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

interface HorizonFailure {
  response?: {
    status?: number;
    data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } };
  };
}

/** Only a 400 with result codes proves the network refused it. Anything else is unknown. */
function classify(error: unknown, txHash: string): SendError {
  if (error instanceof SendError) return error;
  if (error instanceof AccountRequiresMemoError) return new SendError('needs_memo', txHash);
  const response = (error as HorizonFailure | null)?.response;
  const codes = response?.status === 400 ? response.data?.extras?.result_codes : undefined;
  if (!codes) return new SendError('unknown', txHash);
  const operations = codes.operations ?? [];
  if (operations.includes('op_underfunded')) return new SendError('over_balance', txHash);
  if (operations.includes('op_no_trust')) return new SendError('no_trustline', txHash);
  if (operations.includes('op_no_destination')) return new SendError('no_account', txHash);
  if (codes.transaction === 'tx_insufficient_balance') return new SendError('no_fee', txHash);
  return new SendError('rejected', txHash);
}

/**
 * Sends `amount` USDC from the connected wallet. Resolves with the transaction hash only
 * after Horizon accepts it (null in mock mode). It submits at most once: any failure other
 * than `SendError('unknown')` means nothing was moved.
 */
export async function sendUsdc(
  input: { from: string; to: string; amount: string },
  sign: Signer = (xdr, address) => wallet.sign(xdr, address),
): Promise<string | null> {
  if (env.networkPassphrase !== Networks.TESTNET) throw new SendError('not_testnet');
  const { from, to } = input;
  const units = toUnits(input.amount);
  if (units === null || destinationProblem(from, to) || amountProblem(units, null)) {
    throw new SendError('invalid');
  }
  await assertCanReceive(to);
  const funds = await getFunds(from).catch(() => {
    throw new NetworkError();
  });
  if (funds.usdc === null || amountProblem(units, parseMoney(funds.usdc))) {
    throw new SendError('over_balance');
  }
  if (env.useMocks) {
    spendMockFunds(from, units);
    return null;
  }

  const server = horizon();
  const account = await server.loadAccount(from).catch(() => {
    throw new NetworkError();
  });
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({ destination: to, asset: usdcAsset(), amount: toMoneyString(units) }),
    )
    .setTimeout(180)
    .build();
  const signed = TransactionBuilder.fromXDR(await sign(tx.toXDR(), from), Networks.TESTNET);
  // Known before submitting, so an unknown result can still be looked up.
  const hash = toHex(signed.hash());
  try {
    // The memo requirement was checked above: from here on, errors are about this submit.
    const sent = await server.submitTransaction(signed, { skipMemoRequiredCheck: true });
    if (sent.successful === false) throw new SendError('rejected', hash);
  } catch (error) {
    throw classify(error, hash);
  }
  return hash;
}
