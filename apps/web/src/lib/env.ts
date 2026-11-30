/** Typed access to Vite env vars. Names only are committed; values live in .env.local. */
function resolveMocks(): boolean {
  const flag = import.meta.env.VITE_USE_MOCKS;
  if (flag !== undefined) return flag === 'true';
  return !import.meta.env.VITE_API_URL;
}

export const env = {
  apiUrl: import.meta.env.VITE_API_URL ?? '',
  /** An explicit flag wins; with no API URL configured the app runs on the mock server. */
  useMocks: resolveMocks(),
  rpcUrl: import.meta.env.VITE_STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org',
  networkPassphrase: import.meta.env.VITE_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015',
  /** Contract ids and asset come from env, never from code. */
  contractId: import.meta.env.VITE_PRONTO_CONTRACT_ID ?? '',
  usdcSacId: import.meta.env.VITE_USDC_SAC_ID ?? '',
  assetCode: import.meta.env.VITE_ASSET_CODE ?? 'USDC',
  /** Email and Google sign-in (Supabase Auth). Public values; empty means not available. */
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
  supabasePublishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
  /** Google sign-in is not finished: hidden unless this build enables it explicitly. */
  get enableGoogle(): boolean {
    return import.meta.env.VITE_ENABLE_GOOGLE === 'true';
  },
} as const;
