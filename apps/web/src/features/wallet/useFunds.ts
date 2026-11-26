import { useIsMutating, useQuery } from '@tanstack/react-query';
import { getFunds } from '@/chain/funds';

export const fundsKey = (address: string) => ['funds', address] as const;

/** Balances of one account, read from the network. */
export function useFunds(address: string) {
  return useQuery({
    queryKey: fundsKey(address),
    queryFn: () => getFunds(address),
    enabled: address !== '',
  });
}

/** Every classic transaction of an account shares this key. */
export const walletTxKey = (address: string) => ['wallet-tx', address] as const;

/** One account never sends two transactions at once: true while one is in flight. */
export function useWalletBusy(address: string): boolean {
  return useIsMutating({ mutationKey: walletTxKey(address) }) > 0;
}
