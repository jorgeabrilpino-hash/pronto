import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ disconnect: vi.fn(async () => undefined) }));

vi.mock('@/wallet', () => ({
  wallet: { connect: vi.fn(), sign: vi.fn(), disconnect: mocks.disconnect },
}));

beforeEach(() => {
  sessionStorage.clear();
  mocks.disconnect.mockClear();
  vi.resetModules();
});

describe('signOut', () => {
  it('forgets the session and puts the demo back on its own company', async () => {
    const { demoSide, setDemoSide } = await import('@/wallet/demo');
    const { sessionStore } = await import('@/api/session');
    const { signOut } = await import('./signIn');

    setDemoSide('partner');
    expect(demoSide()).toBe('partner');
    await signOut();

    expect(demoSide()).toBe('me');
    expect(sessionStore.get()).toBeNull();
    expect(sessionStorage.getItem('pronto.session')).toBeNull();
    expect(mocks.disconnect).toHaveBeenCalledTimes(1);
  });

  it('clears the session before it waits for the wallet, even if the wallet fails', async () => {
    mocks.disconnect.mockRejectedValueOnce(new Error('extension gone'));
    const { sessionStore } = await import('@/api/session');
    const { signOut } = await import('./signIn');

    await expect(signOut()).rejects.toThrow('extension gone');
    expect(sessionStore.get()).toBeNull();
  });
});
