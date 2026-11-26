// @vitest-environment node
import { Account, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDemoKeys,
  DEMO_KEYS_STORAGE,
  demoSigner,
  demoWallet,
  forgetDemoKeys,
  loadDemoKeys,
} from './demo';
import { wallet, walletKind } from './index';

const { envMock } = vi.hoisted(() => ({
  envMock: { useMocks: false, networkPassphrase: 'Test SDF Network ; September 2015' },
}));
vi.mock('@/lib/env', () => ({ env: envMock }));

const stored = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
});

function challenge(address: string, passphrase: string = Networks.TESTNET): string {
  return new TransactionBuilder(new Account(address, '-1'), {
    fee: '100',
    networkPassphrase: passphrase,
  })
    .addOperation(Operation.manageData({ name: 'pronto auth', value: 'nonce' }))
    .setTimeout(300)
    .build()
    .toXDR();
}

function signedByOnTestnet(xdr: string, address: string): boolean {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  const signature = tx.signatures[0]?.signature;
  return !!signature && Keypair.fromPublicKey(address).verify(tx.hash(), signature);
}

beforeEach(() => {
  stored.clear();
  forgetDemoKeys();
  envMock.useMocks = false;
  envMock.networkPassphrase = Networks.TESTNET;
});

describe('demo wallet keys', () => {
  it('creates two different accounts once and reuses them after a reload', () => {
    const first = createDemoKeys();
    expect(first.me.publicKey()).not.toBe(first.partner.publicKey());
    const again = createDemoKeys();
    expect(again.me.publicKey()).toBe(first.me.publicKey());
    expect(loadDemoKeys()?.partner.publicKey()).toBe(first.partner.publicKey());
    expect(stored.has(DEMO_KEYS_STORAGE)).toBe(true);
  });

  it('forgetting them gives new accounts', () => {
    const first = createDemoKeys().me.publicKey();
    forgetDemoKeys();
    expect(loadDemoKeys()).toBeNull();
    expect(createDemoKeys().me.publicKey()).not.toBe(first);
  });

  it('treats a damaged entry as no demo at all', () => {
    stored.set(DEMO_KEYS_STORAGE, '{"me":"nope"}');
    expect(loadDemoKeys()).toBeNull();
  });
});

describe('testnet only', () => {
  it('creates no key outside testnet', () => {
    envMock.networkPassphrase = Networks.PUBLIC;
    expect(() => createDemoKeys()).toThrow(expect.objectContaining({ kind: 'network' }));
    expect(stored.size).toBe(0);
  });

  it('refuses to connect or sign with any other passphrase', async () => {
    const { me } = createDemoKeys();
    const xdr = challenge(me.publicKey());
    envMock.networkPassphrase = Networks.PUBLIC;
    await expect(demoWallet.connect()).rejects.toMatchObject({ kind: 'network' });
    await expect(demoWallet.sign(xdr, me.publicKey())).rejects.toMatchObject({ kind: 'network' });
    await expect(demoSigner(me)(xdr, me.publicKey())).rejects.toMatchObject({ kind: 'network' });
  });

  it('signs for testnet with the demo account only', async () => {
    const { me, partner } = createDemoKeys();
    await expect(demoWallet.connect()).resolves.toBe(me.publicKey());
    const signed = await demoWallet.sign(challenge(me.publicKey()), me.publicKey());
    expect(signedByOnTestnet(signed, me.publicKey())).toBe(true);
    await expect(
      demoWallet.sign(challenge(me.publicKey()), partner.publicKey()),
    ).rejects.toMatchObject({ kind: 'rejected' });
    const other = await demoSigner(partner)(challenge(partner.publicKey()), partner.publicKey());
    expect(signedByOnTestnet(other, partner.publicKey())).toBe(true);
  });

  it('says the wallet is missing when there is no demo', async () => {
    await expect(demoWallet.connect()).rejects.toMatchObject({ kind: 'missing' });
    await expect(demoWallet.sign('xdr', 'G')).rejects.toMatchObject({ kind: 'missing' });
  });

  it('answers the placeholder challenge of the mock API', async () => {
    envMock.useMocks = true;
    const { me } = createDemoKeys();
    await expect(demoSigner(me)('mock-challenge:ab', me.publicKey())).resolves.toBe(
      'signed:mock-challenge:ab',
    );
  });
});

describe('wallet kind', () => {
  it('keeps demo and treats anything unknown as a real wallet', () => {
    expect(walletKind()).toBe('kit');
    stored.set('pronto.wallet', 'demo');
    expect(walletKind()).toBe('demo');
    stored.set('pronto.wallet', 'something-else');
    expect(walletKind()).toBe('kit');
  });

  it('routes the shared wallet to the demo account', async () => {
    const { me } = createDemoKeys();
    stored.set('pronto.wallet', 'demo');
    await expect(wallet.connect()).resolves.toBe(me.publicKey());
    const signed = await wallet.sign(challenge(me.publicKey()), me.publicKey());
    expect(signedByOnTestnet(signed, me.publicKey())).toBe(true);
  });
});
