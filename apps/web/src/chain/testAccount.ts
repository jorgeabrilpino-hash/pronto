import { activateUsdc, fundWithFriendbot, getFunds } from './funds';

export { fundWithFriendbot } from './funds';

/** Funds the new account and adds the USDC trustline (signed locally). Safe to retry. */
export async function prepareTestAccount(address: string): Promise<void> {
  await fundWithFriendbot(address);
  const funds = await getFunds(address);
  if (funds.usdc === null) await activateUsdc(address);
}
