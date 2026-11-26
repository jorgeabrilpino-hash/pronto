// @vitest-environment node
import { readFileSync } from 'node:fs';
import { Keypair, scValToNative } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { contractArgs } from './operation';

const RUST = new URL('../../../../contracts/pronto_offer/src/lib.rs', import.meta.url);

/** Parameter names of a contract function, in order, without `env`. */
function rustParams(fn: string): string[] {
  const source = readFileSync(RUST, 'utf8');
  const signature = new RegExp(`pub fn ${fn}\\(([^)]*)\\)`).exec(source)?.[1] ?? '';
  return signature
    .split(',')
    .map((part) => part.split(':')[0]?.trim() ?? '')
    .filter((name) => name !== '' && name !== 'env');
}

const plain = (value: unknown) => (value instanceof Uint8Array ? [...value] : value);

describe('contract call arguments', () => {
  const buyer = Keypair.random().publicKey();
  const supplier = Keypair.random().publicKey();
  const offerIdHex = 'ab'.repeat(32);
  const offerIdBytes = Array.from({ length: 32 }, () => 0xab);

  it('create_offer sends the arguments in the order the contract declares them', () => {
    const sent = contractArgs({
      kind: 'create',
      address: buyer,
      offerIdHex,
      buyer,
      supplier,
      face: 1_000_000_000n,
      net: 985_000_000n,
      expiresAt: '2026-12-01T00:00:00Z',
    }).map((value) => plain(scValToNative(value)));
    const byName: Record<string, unknown> = {
      offer_id: offerIdBytes,
      buyer,
      supplier,
      face: 1_000_000_000n,
      net: 985_000_000n,
      expires_at: BigInt(Date.parse('2026-12-01T00:00:00Z') / 1000),
    };
    const order = rustParams('create_offer');
    expect(order).toHaveLength(6);
    expect(sent).toEqual(order.map((name) => byName[name]));
  });

  it.each(['accept', 'reclaim'] as const)('%s sends only the offer id', (kind) => {
    const sent = contractArgs({ kind, address: buyer, offerIdHex }).map((value) =>
      plain(scValToNative(value)),
    );
    expect(rustParams(kind)).toEqual(['offer_id']);
    expect(sent).toEqual([offerIdBytes]);
  });
});
