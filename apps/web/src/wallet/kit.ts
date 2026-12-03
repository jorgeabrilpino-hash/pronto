import { KitEventType, Networks, StellarWalletsKit } from '@creit.tech/stellar-wallets-kit';
import { AlbedoModule } from '@creit.tech/stellar-wallets-kit/modules/albedo';
import { HanaModule } from '@creit.tech/stellar-wallets-kit/modules/hana';
import { LobstrModule } from '@creit.tech/stellar-wallets-kit/modules/lobstr';
import { RabetModule } from '@creit.tech/stellar-wallets-kit/modules/rabet';
import { VARIAL_ID, VarialModule } from '@creit.tech/stellar-wallets-kit/modules/varial';
import { xBullModule } from '@creit.tech/stellar-wallets-kit/modules/xbull';
import { env } from '@/lib/env';
import { WalletError, type WalletErrorKind, type WalletPort } from './types';

let ready = false;

/**
 * Any of these wallets can sign in: the kit's own modal lists the ones that are installed
 * (Varial, xBull, LOBSTR, Rabet, Hana) and Albedo, which needs no installation.
 */
function init(): void {
  if (ready) return;
  StellarWalletsKit.init({
    network: Networks.TESTNET,
    modules: [
      new VarialModule(),
      new xBullModule(),
      new AlbedoModule(),
      new LobstrModule(),
      new RabetModule(),
      new HanaModule(),
    ],
  });
  ready = true;
}

/** The network the active wallet is set to, or null when it cannot say. */
async function walletNetwork(): Promise<string | null> {
  try {
    return (await StellarWalletsKit.getNetwork()).networkPassphrase;
  } catch {
    return null;
  }
}

/** The address the active wallet holds right now, or null when it cannot say. */
async function currentAddress(): Promise<string | null> {
  try {
    const { address } = await StellarWalletsKit.selectedModule.getAddress();
    return address !== '' ? address : null;
  } catch {
    return null;
  }
}

/** True while a transaction is waiting for the wallet: nothing else may talk to it then. */
let signing = false;

/**
 * Only Varial answers "which address do you hold?" silently. The others (Albedo, xBull
 * without its extension, and likely Rabet, Hana and LOBSTR) may open a window each time,
 * so for them the app relies on the kit's own events and never polls.
 */
const SILENT_WALLETS = new Set<string>([VARIAL_ID]);

/** Wallets through Stellar Wallets Kit, TESTNET only. */
export const kitWallet: WalletPort = {
  async connect() {
    init();
    let address: string;
    try {
      // The modal lets the person choose a wallet; it rejects when they close it.
      ({ address } = await StellarWalletsKit.authModal());
    } catch (cause) {
      throw new WalletError(classify(cause), cause);
    }
    const network = await walletNetwork();
    if (network !== null && network !== Networks.TESTNET) throw new WalletError('network');
    return address;
  },
  async sign(xdr, address) {
    init();
    signing = true;
    try {
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
        networkPassphrase: env.networkPassphrase,
        address,
      });
      return signedTxXdr;
    } catch (cause) {
      throw new WalletError(classify(cause), cause);
    } finally {
      signing = false;
    }
  },
  async disconnect() {
    // Also after a reload, so the kit's saved account is cleared on sign-out.
    init();
    await StellarWalletsKit.disconnect().catch(() => undefined);
  },
  /**
   * Tells when the wallet no longer holds the signed-in address. It looks again when the
   * tab regains focus and every 15 seconds, only for wallets that answer silently.
   */
  watch(onChange) {
    // After a page reload the kit is not started yet, but a session may still be open.
    init();
    let checking = false;
    const check = async () => {
      if (checking || signing || document.visibilityState !== 'visible') return;
      try {
        if (!SILENT_WALLETS.has(StellarWalletsKit.selectedModule.productId)) return;
      } catch {
        // No wallet chosen in this load: nothing to compare with.
        return;
      }
      checking = true;
      try {
        const address = await currentAddress();
        if (address !== null) onChange(address);
      } finally {
        checking = false;
      }
    };
    const offState = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (e) => {
      if (e.payload.address) onChange(e.payload.address);
    });
    const offDisconnect = StellarWalletsKit.on(KitEventType.DISCONNECT, () => onChange(null));
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const timer = setInterval(onFocus, 15_000);
    return () => {
      offState();
      offDisconnect();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      clearInterval(timer);
    };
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
