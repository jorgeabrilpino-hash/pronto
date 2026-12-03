export interface WalletPort {
  /** Asks the wallet for the active address (opens the extension prompt if needed). */
  connect(): Promise<string>;
  /** Signs a transaction XDR (never sent by the wallet itself). Returns the signed XDR. */
  sign(xdr: string, address: string): Promise<string>;
  disconnect(): Promise<void>;
  /**
   * Real wallets only. Calls back with the address the wallet holds when it changes, or
   * null when it was disconnected; returns the function that stops watching.
   */
  watch?(onChange: (address: string | null) => void): () => void;
}

export type WalletErrorKind = 'missing' | 'rejected' | 'network' | 'failed';

/** Not installed, declined by the person, on another network, or any other wallet failure. */
export class WalletError extends Error {
  readonly kind: WalletErrorKind;
  constructor(kind: WalletErrorKind, cause?: unknown) {
    super(kind, { cause });
    this.name = 'WalletError';
    this.kind = kind;
  }
}
