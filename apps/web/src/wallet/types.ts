export interface WalletPort {
  /** Asks the wallet for the active address (opens the extension prompt if needed). */
  connect(): Promise<string>;
  /** Signs a transaction XDR (never sent by the wallet itself). Returns the signed XDR. */
  sign(xdr: string, address: string): Promise<string>;
  disconnect(): Promise<void>;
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
