import { env } from '@/lib/env';
import { mockWallet } from './mock';
import type { WalletPort } from './types';

/** `kit` is a real wallet; `demo` is the valueless one-tap demo. */
export type WalletKind = 'kit' | 'demo';

const KIND = 'pronto.wallet';

export function walletKind(): WalletKind {
  try {
    // Anything unknown is treated as a real wallet.
    return localStorage.getItem(KIND) === 'demo' ? 'demo' : 'kit';
  } catch {
    return 'kit';
  }
}

export function setWalletKind(kind: WalletKind): void {
  try {
    localStorage.setItem(KIND, kind);
  } catch {
    // Storage blocked: the choice lasts only for this load.
  }
}

/** One interface for both: Varial/Freighter through the kit, or the demo. */
async function impl(): Promise<WalletPort> {
  // The demo signs for real (testnet) also when the API is mocked.
  if (walletKind() === 'demo') return (await import('./demo')).demoWallet;
  if (env.useMocks) return mockWallet;
  return (await import('./kit')).kitWallet;
}

export const wallet: WalletPort = {
  connect: async () => (await impl()).connect(),
  async sign(xdr, address) {
    const w = await impl();
    // The mock API issues placeholder challenges that are not real transactions.
    if (env.useMocks && xdr.startsWith('mock-')) {
      await w.connect();
      return `signed:${xdr}`;
    }
    return w.sign(xdr, address);
  },
  async disconnect() {
    await (await impl()).disconnect();
  },
};

/**
 * Watches the real wallet for a different address or a disconnection. The demo and the
 * mock wallet never change on their own, so they are not watched.
 */
export function watchWallet(onChange: (address: string | null) => void): () => void {
  if (walletKind() === 'demo' || env.useMocks) return () => undefined;
  let stop: () => void = () => undefined;
  let stopped = false;
  void import('./kit').then(({ kitWallet }) => {
    if (!stopped) stop = kitWallet.watch?.(onChange) ?? stop;
  });
  return () => {
    stopped = true;
    stop();
  };
}
export { WalletError } from './types';
