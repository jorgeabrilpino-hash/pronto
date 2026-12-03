import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WALLET_MESSAGES } from '@/lib/messages';
import { kitWallet } from './kit';
import { WalletError } from './types';

type Handler = (event: { payload: { address?: string } }) => void;

const mocks = vi.hoisted(() => ({
  authModal: vi.fn(),
  signTransaction: vi.fn(),
  getNetwork: vi.fn(),
  getAddress: vi.fn(),
  handlers: new Map<string, Handler>(),
  productId: { current: 'varial' },
}));

vi.mock('@creit.tech/stellar-wallets-kit', () => ({
  Networks: { TESTNET: 'Test SDF Network ; September 2015' },
  KitEventType: { STATE_UPDATED: 'STATE_UPDATE', DISCONNECT: 'DISCONNECT' },
  StellarWalletsKit: {
    init: () => undefined,
    authModal: mocks.authModal,
    signTransaction: mocks.signTransaction,
    getNetwork: mocks.getNetwork,
    disconnect: async () => undefined,
    get selectedModule() {
      return { productId: mocks.productId.current, getAddress: mocks.getAddress };
    },
    on: (type: string, handler: Handler) => {
      mocks.handlers.set(type, handler);
      return () => mocks.handlers.delete(type);
    },
  },
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/varial', () => ({
  VARIAL_ID: 'varial',
  VarialModule: class {},
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/xbull', () => ({ xBullModule: class {} }));
vi.mock('@creit.tech/stellar-wallets-kit/modules/albedo', () => ({
  ALBEDO_ID: 'albedo',
  AlbedoModule: class {},
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/lobstr', () => ({ LobstrModule: class {} }));
vi.mock('@creit.tech/stellar-wallets-kit/modules/rabet', () => ({ RabetModule: class {} }));
vi.mock('@creit.tech/stellar-wallets-kit/modules/hana', () => ({ HanaModule: class {} }));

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
  mocks.authModal.mockReset().mockResolvedValue({ address: 'GADDRESS' });
  mocks.signTransaction.mockReset().mockResolvedValue({ signedTxXdr: 'signed' });
  mocks.getNetwork.mockReset().mockResolvedValue({ networkPassphrase: TESTNET });
  mocks.getAddress.mockReset().mockResolvedValue({ address: 'GADDRESS' });
  mocks.handlers.clear();
  mocks.productId.current = 'varial';
});

describe('wallet kit errors (the kit throws plain objects, not Error)', () => {
  it('an absent extension is "missing", never "not signed"', async () => {
    mocks.authModal.mockRejectedValue({ code: -1, message: 'Varial is not connected' });
    expect(await kindOf(kitWallet.connect())).toBe('missing');
  });

  it('a prompt the person declines is "rejected"', async () => {
    mocks.authModal.mockRejectedValue({ code: -4, message: 'The user rejected this request.' });
    expect(await kindOf(kitWallet.connect())).toBe('rejected');
  });

  it('closing the wallet chooser is "rejected" too', async () => {
    mocks.authModal.mockRejectedValue({ code: -1, message: 'The user closed the modal.' });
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

describe('keeping the wallet in sync', () => {
  it('reports a new address and a disconnection, ignores an empty update', async () => {
    await kitWallet.connect();
    const seen: Array<string | null> = [];
    const stop = kitWallet.watch?.((a) => seen.push(a));
    mocks.handlers.get('STATE_UPDATE')?.({ payload: { address: 'GOTHER' } });
    mocks.handlers.get('STATE_UPDATE')?.({ payload: {} });
    mocks.handlers.get('DISCONNECT')?.({ payload: {} });
    expect(seen).toEqual(['GOTHER', null]);
    stop?.();
    expect(mocks.handlers.size).toBe(0);
  });

  it('looks at the wallet again when the tab regains focus', async () => {
    await kitWallet.connect();
    mocks.getAddress.mockResolvedValue({ address: 'GSWITCHED' });
    const seen: Array<string | null> = [];
    const stop = kitWallet.watch?.((a) => seen.push(a));
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(seen).toEqual(['GSWITCHED']));
    stop?.();
  });

  it.each(['albedo', 'xbull', 'rabet'])(
    'never reads %s in the background (it may open a window)',
    async (id) => {
      await kitWallet.connect();
      mocks.productId.current = id;
      const stop = kitWallet.watch?.(() => undefined);
      window.dispatchEvent(new Event('focus'));
      await new Promise((r) => setTimeout(r, 20));
      expect(mocks.getAddress).not.toHaveBeenCalled();
      stop?.();
    },
  );

  it('does not talk to the wallet while a transaction waits for its signature', async () => {
    await kitWallet.connect();
    let release: (v: { signedTxXdr: string }) => void = () => undefined;
    mocks.signTransaction.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const stop = kitWallet.watch?.(() => undefined);
    const pending = kitWallet.sign('xdr', 'GADDRESS');
    window.dispatchEvent(new Event('focus'));
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.getAddress).not.toHaveBeenCalled();
    release({ signedTxXdr: 'signed' });
    await pending;
    stop?.();
  });

  it('asks the wallet once at a time', async () => {
    await kitWallet.connect();
    let release: (v: { address: string }) => void = () => undefined;
    mocks.getAddress.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const stop = kitWallet.watch?.(() => undefined);
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.getAddress).toHaveBeenCalledTimes(1);
    release({ address: 'GADDRESS' });
    stop?.();
  });

  it('can sign out after a reload, before anything was connected', async () => {
    await expect(kitWallet.disconnect()).resolves.toBeUndefined();
  });
});
