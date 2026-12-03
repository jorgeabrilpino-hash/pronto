import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { env } from '@/lib/env';
import { WalletError, type WalletPort } from './types';

/**
 * TESTNET-only demo wallet: valueless pretend money, so there is no PIN. The keys of the
 * two demo accounts are generated in the browser and kept unencrypted in localStorage.
 * They never leave the device, and they only ever sign for testnet.
 */
export const DEMO_KEYS_STORAGE = 'pronto.demo.keys';

/** `me` is the visitor; `partner` is the other side of the sample invoices. */
export interface DemoKeys {
  me: Keypair;
  partner: Keypair;
}

/** Used when storage is blocked: the demo then lasts only for this load. */
let memory: string | null = null;

function readRaw(): string | null {
  try {
    return localStorage.getItem(DEMO_KEYS_STORAGE) ?? memory;
  } catch {
    return memory;
  }
}

export function loadDemoKeys(): DemoKeys | null {
  const raw = readRaw();
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { me?: unknown; partner?: unknown } | null;
    return {
      me: Keypair.fromSecret(String(saved?.me)),
      partner: Keypair.fromSecret(String(saved?.partner)),
    };
  } catch {
    return null;
  }
}

export function assertTestnet(): void {
  if (env.networkPassphrase !== Networks.TESTNET) throw new WalletError('network');
}

/** The saved demo accounts, or two new ones. */
export function createDemoKeys(): DemoKeys {
  assertTestnet();
  const saved = loadDemoKeys();
  if (saved) return saved;
  const keys = { me: Keypair.random(), partner: Keypair.random() };
  const raw = JSON.stringify({ me: keys.me.secret(), partner: keys.partner.secret() });
  memory = raw;
  try {
    localStorage.setItem(DEMO_KEYS_STORAGE, raw);
  } catch {
    // Storage blocked: `memory` keeps them.
  }
  return keys;
}

export function forgetDemoKeys(): void {
  memory = null;
  setDemoSide('me');
  try {
    localStorage.removeItem(DEMO_KEYS_STORAGE);
  } catch {
    // Storage blocked: nothing was saved there.
  }
}

/** Signs as one demo account, and as nobody else. */
export function demoSigner(keypair: Keypair): WalletPort['sign'] {
  return async (xdr, address) => {
    assertTestnet();
    if (address !== keypair.publicKey()) throw new WalletError('rejected');
    // The mock API issues placeholder challenges that are not real transactions.
    if (env.useMocks && xdr.startsWith('mock-')) return `signed:${xdr}`;
    // Testnet passphrase is fixed here: a demo key can never sign for mainnet.
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    tx.sign(keypair);
    return tx.toXDR();
  };
}

/** Which of the two demo accounts this tab is using: the visitor's or the partner's. */
export type DemoSide = 'me' | 'partner';
const SIDE_KEY = 'pronto.demo.side';

export function demoSide(): DemoSide {
  try {
    return sessionStorage.getItem(SIDE_KEY) === 'partner' ? 'partner' : 'me';
  } catch {
    return 'me';
  }
}

export function setDemoSide(side: DemoSide): void {
  try {
    if (side === 'partner') sessionStorage.setItem(SIDE_KEY, 'partner');
    else sessionStorage.removeItem(SIDE_KEY);
  } catch {
    // Storage blocked: the tab keeps using the visitor's account.
  }
}

function mine(): Keypair {
  const keys = loadDemoKeys();
  if (!keys) throw new WalletError('missing');
  return keys[demoSide()];
}

export const demoWallet: WalletPort = {
  async connect() {
    assertTestnet();
    return mine().publicKey();
  },
  async sign(xdr, address) {
    return demoSigner(mine())(xdr, address);
  },
  async disconnect() {},
};
