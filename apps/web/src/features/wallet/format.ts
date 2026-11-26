import { parseMoney } from '@/lib/money';

const CENT = 100_000n;
const NNBSP = '\u202f';

/**
 * "3500.5" -> "3 500,50": always 2 decimals (DESIGN.md section 4). Extra decimals are cut,
 * never rounded up, so a balance is never shown bigger than it is. Never `Number`.
 */
export function formatMoney(value: string | bigint): string {
  const cents = (typeof value === 'bigint' ? value : parseMoney(value)) / CENT;
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
  return `${whole},${(cents % 100n).toString().padStart(2, '0')}`;
}

/** Plain text a screen reader reads as one amount. */
export function spokenMoney(value: string | bigint, currency = 'USDC'): string {
  return `${formatMoney(value).replaceAll(NNBSP, '')} ${currency}`;
}

const EXPLORER = 'https://stellar.expert/explorer/testnet';
export const accountUrl = (address: string) => `${EXPLORER}/account/${address}`;
export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
