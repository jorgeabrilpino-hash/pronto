import { Networks, StellarWalletsKit } from '@creit.tech/stellar-wallets-kit';
import { VARIAL_ID, VarialModule } from '@creit.tech/stellar-wallets-kit/modules/varial';
import { env } from '@/lib/env';
import { WalletError, type WalletErrorKind, type WalletPort } from './types';

let ready = false;
const varial = new VarialModule();

function init(): void {
  if (ready) return;
  StellarWalletsKit.init({ network: Networks.TESTNET, modules: [varial] });
  StellarWalletsKit.setWallet(VARIAL_ID);
  ready = true;
}

/** The network the wallet is set to, or null when it cannot say. */
async function walletNetwork(): Promise<string | null> {
  try {
    return (await varial.getNetwork()).networkPassphrase;
  } catch {
    return null;
  }
}

/** Varial (Freighter renamed) through Stellar Wallets Kit, TESTNET only. */
export const kitWallet: WalletPort = {
  async connect() {
    init();
    let address: string;
    try {
      ({ address } = await StellarWalletsKit.fetchAddress());
    } catch (cause) {
      throw new WalletError(classify(cause), cause);
    }
    const network = await walletNetwork();
    if (network !== null && network !== Networks.TESTNET) throw new WalletError('network');
    return address;
  },
  async sign(xdr, address) {
    init();
    try {
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
        networkPassphrase: env.networkPassphrase,
        address,
      });
      return signedTxXdr;
    } catch (cause) {
      throw new WalletError(classify(cause), cause);
    }
  },
  async disconnect() {
    if (!ready) return;
    await StellarWalletsKit.disconnect().catch(() => undefined);
  },
};

/** The kit throws plain objects ({ code, message }), so String(error) says nothing. */
function classify(error: unknown): WalletErrorKind {
  const message = (error as { message?: unknown } | null)?.message;
  const text = typeof message === 'string' ? message : String(error);
  if (/not connected|not (installed|available|found)|no wallet|unavailable/i.test(text)) {
    return 'missing';
  }
  if (/reject|declin|denied|cancel|not allowed|closed/i.test(text)) return 'rejected';
  return 'failed';
}
