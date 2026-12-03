import { env } from '@/lib/env';

/**
 * Shown only when the app runs on its built-in simulated server: balances, invoices and
 * the "wallet" are invented there, so nothing on screen is real or comes from a wallet.
 */
export function MockBanner() {
  if (!env.useMocks) return null;
  return (
    <p
      role="status"
      className="fixed inset-x-0 top-0 z-50 bg-stellar px-3 py-1 text-center text-xs font-bold text-ink"
    >
      Datos simulados: nada de esto es real ni viene de tu billetera.
    </p>
  );
}
