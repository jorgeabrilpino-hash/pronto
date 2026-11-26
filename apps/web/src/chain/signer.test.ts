// @vitest-environment node
import { Account, Keypair, Networks, rpc, TransactionBuilder } from '@stellar/stellar-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runOperation } from './operation';

const { sign } = vi.hoisted(() => ({ sign: vi.fn() }));
vi.mock('@/lib/env', () => ({
  env: {
    useMocks: false,
    networkPassphrase: 'Test SDF Network ; September 2015',
    rpcUrl: 'https://rpc.test',
    contractId: 'CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4',
  },
}));
vi.mock('@/wallet', () => ({ wallet: { sign } }));
// Assembling needs real simulation data: hand back the built transaction instead.
vi.mock('@stellar/stellar-sdk', async (orig) => {
  const real = await orig<typeof import('@stellar/stellar-sdk')>();
  return {
    ...real,
    rpc: {
      Server: real.rpc.Server,
      Api: { ...real.rpc.Api, isSimulationError: () => false },
      assembleTransaction: (tx: unknown) => ({ build: () => tx }),
    },
  };
});

afterEach(() => vi.restoreAllMocks());

describe('contract call with its own signer', () => {
  it('signs with that account and never asks the connected wallet', async () => {
    const key = Keypair.random();
    const server = rpc.Server.prototype;
    vi.spyOn(server, 'getAccount').mockResolvedValue(new Account(key.publicKey(), '1'));
    vi.spyOn(server, 'simulateTransaction').mockResolvedValue({} as never);
    vi.spyOn(server, 'sendTransaction').mockResolvedValue({
      status: 'PENDING',
      hash: 'abc',
    } as never);
    vi.spyOn(server, 'getTransaction').mockResolvedValue({ status: 'SUCCESS' } as never);
    const signer = vi.fn(async (xdr: string, _address: string) => {
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
      tx.sign(key);
      return tx.toXDR();
    });

    await expect(
      runOperation(
        { kind: 'accept', address: key.publicKey(), offerIdHex: 'ab'.repeat(32) },
        () => undefined,
        signer,
      ),
    ).resolves.toBe('abc');

    expect(signer).toHaveBeenCalledTimes(1);
    expect(signer.mock.calls[0]?.[1]).toBe(key.publicKey());
    expect(sign).not.toHaveBeenCalled();
  });
});
