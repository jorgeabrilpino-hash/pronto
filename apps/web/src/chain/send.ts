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

export type SendProblem =
  | 'bad_address'
  | 'self'
  | 'bad_amount'
  | 'ambiguous_amount'
  | 'zero'
  | 'over_balance';

/** "1,000" or "1.000": one thousand for some people, one for others. */
const AMBIGUOUS_AMOUNT = /^\d{1,3}[.,]\d{3}$/;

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
  // Only what a person typed can be ambiguous: `sendUsdc` takes the canonical amount.
  const badAmount = AMBIGUOUS_AMOUNT.test(input.amount.trim())
    ? 'ambiguous_amount'
    : units === null
      ? 'bad_amount'
      : amountProblem(units, parseMoney(input.balance));
  if (units === null || badDestination || badAmount) {
    return {
      ok: false,
      ...(badDestination ? { destination: badDestination } : {}),
      ...(badAmount ? { amount: badAmount } : {}),
    };
  }
  return { ok: true, destination, units, amount: toMoneyString(units) };
}

/** A send that may have reached the network, kept until its sender says they checked it. */
export interface UnconfirmedSend {
  destination: string;
  amount: string;
  txHash: string | null;
  /** ISO time of the attempt; empty when the stored note cannot be read. */
  at: string;
}

const noteKey = (sender: string) => `pronto.send.unconfirmed.${sender}`;
/** Holds a note only while the browser storage refuses to take it. */
const unsaved = new Map<string, string>();

function parseNote(raw: string): UnconfirmedSend {
  const unreadable = { destination: '', amount: '', txHash: null, at: '' };
  try {
    const note = JSON.parse(raw) as Partial<UnconfirmedSend> | null;
    const { destination, amount, txHash, at } = note ?? {};
    if (typeof destination !== 'string' || typeof amount !== 'string') return unreadable;
    // The screen formats this amount, so it must be one.
    if (!/^\d+(\.\d{1,7})?$/.test(amount)) return unreadable;
    if (typeof at !== 'string' || (txHash !== null && typeof txHash !== 'string')) {
      return unreadable;
    }
    return { destination, amount, txHash, at };
  } catch {
    // Something was noted: better a warning without details than a second payment.
    return unreadable;
  }
}

/** One note per sender address. No method throws, whatever the browser storage does. */
export const unconfirmedSend = {
  load(sender: string): UnconfirmedSend | null {
    let raw = unsaved.get(sender) ?? null;
    if (raw === null) {
      try {
        raw = localStorage.getItem(noteKey(sender));
      } catch {
        return null;
      }
    }
    return raw === null ? null : parseNote(raw);
  },
  save(sender: string, note: UnconfirmedSend): void {
    const raw = JSON.stringify(note);
    try {
      localStorage.setItem(noteKey(sender), raw);
      unsaved.delete(sender);
    } catch {
      unsaved.set(sender, raw);
    }
  },
  clear(sender: string): void {
    unsaved.delete(sender);
    try {
      localStorage.removeItem(noteKey(sender));
    } catch {
      // Nothing to do: without storage there is no stored note.
    }
  },
};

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
  // Noted before submitting: a reload while waiting must not forget the doubt.
  unconfirmedSend.save(from, {
    destination: to,
    amount: toMoneyString(units),
    txHash: hash,
    at: new Date().toISOString(),
  });
  try {
    // The memo requirement was checked above: from here on, errors are about this submit.
    const sent = await server.submitTransaction(signed, { skipMemoRequiredCheck: true });
    if (sent.successful === false) throw new SendError('rejected', hash);
  } catch (error) {
    const failure = classify(error, hash);
    if (failure.kind !== 'unknown') unconfirmedSend.clear(from);
    throw failure;
  }
  unconfirmedSend.clear(from);
  return hash;
}
