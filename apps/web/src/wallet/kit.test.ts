import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WALLET_MESSAGES } from '@/lib/messages';
import { kitWallet } from './kit';
import { WalletError } from './types';

const mocks = vi.hoisted(() => ({
  fetchAddress: vi.fn(),
  signTransaction: vi.fn(),
  getNetwork: vi.fn(),
}));

vi.mock('@creit.tech/stellar-wallets-kit', () => ({
  Networks: { TESTNET: 'Test SDF Network ; September 2015' },
  StellarWalletsKit: {
    init: () => undefined,
    setWallet: () => undefined,
    fetchAddress: mocks.fetchAddress,
    signTransaction: mocks.signTransaction,
    disconnect: async () => undefined,
  },
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/varial', () => ({
  VARIAL_ID: 'varial',
  VarialModule: class {
    getNetwork = mocks.getNetwork;
  },
}));

const TESTNET = 'Test SDF Network ; September 2015';

async function kindOf(run: Promise<unknown>) {
  const error = await run.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WalletError);
  return (error as WalletError).kind;
}

beforeEach(() => {
  mocks.fetchAddress.mockReset().mockResolvedValue({ address: 'GADDRESS' });
  mocks.signTransaction.mockReset().mockResolvedValue({ signedTxXdr: 'signed' });
  mocks.getNetwork.mockReset().mockResolvedValue({ networkPassphrase: TESTNET });
});

describe('wallet kit errors (the kit throws plain objects, not Error)', () => {
  it('an absent extension is "missing", never "not signed"', async () => {
    mocks.fetchAddress.mockRejectedValue({ code: -1, message: 'Varial is not connected' });
    expect(await kindOf(kitWallet.connect())).toBe('missing');
  });

  it('a prompt the person declines is "rejected"', async () => {
    mocks.fetchAddress.mockRejectedValue({ code: -4, message: 'The user rejected this request.' });
    expect(await kindOf(kitWallet.connect())).toBe('rejected');
  });

  it('a wallet on another network is reported before anything is signed', async () => {
    mocks.getNetwork.mockResolvedValue({
      networkPassphrase: 'Public Global Stellar Network ; September 2015',
    });
    expect(await kindOf(kitWallet.connect())).toBe('network');
    expect(mocks.signTransaction).not.toHaveBeenCalled();
  });

  it('connects on testnet, also if the wallet cannot report its network', async () => {
    await expect(kitWallet.connect()).resolves.toBe('GADDRESS');
    mocks.getNetwork.mockRejectedValue({ code: -1, message: 'unsupported' });
    await expect(kitWallet.connect()).resolves.toBe('GADDRESS');
  });

  it('anything else is "failed", also while signing', async () => {
    mocks.signTransaction.mockRejectedValue({ code: -1, message: 'Internal error' });
    expect(await kindOf(kitWallet.sign('xdr', 'GADDRESS'))).toBe('failed');
  });

  it('each kind says something different and useful', () => {
    const texts = Object.values(WALLET_MESSAGES).map((m) => m.message);
    expect(new Set(texts).size).toBe(4);
    expect(WALLET_MESSAGES.missing.message).toContain('Varial');
    expect(WALLET_MESSAGES.network.message).toContain('Testnet');
  });
});
