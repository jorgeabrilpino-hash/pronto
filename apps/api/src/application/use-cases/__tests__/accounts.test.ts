import { AuthExchangeResponseSchema, AuthLinkResponseSchema, DomainError } from '@pronto/shared';
import { describe, expect, it } from 'vitest';
import { EXCHANGE_CLIENT_RATE, EXCHANGE_UNKNOWN_CLIENT_RATE, LINK_WALLET_RATE } from '../accounts';
import { SESSION_TTL_SECONDS } from '../auth';
import type { Actor } from '../shared';
import { expectCode, type Kit, makeKit, START, wallet } from './kit';

const TOKEN_A = 'supabase-access-token-aaaaaaaaaaaa';
const TOKEN_B = 'supabase-access-token-bbbbbbbbbbbb';
const ANA = { userId: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com' };
const BETO = { userId: '22222222-2222-4222-8222-222222222222', email: 'beto@example.com' };

/** A kit where Ana and Beto have a valid identity token. */
function identityKit(): Kit {
  const kit = makeKit();
  kit.a.identity.add(TOKEN_A, ANA);
  kit.a.identity.add(TOKEN_B, BETO);
  return kit;
}

/** A session signed at the kit start time, so it is fresh unless the clock moves. */
const signedIn = (n: number): Actor => ({
  address: wallet(n),
  companyId: null,
  issuedAt: START,
});

describe('LinkAccount needs a freshly signed session (S1)', () => {
  const linkAfter = async (seconds: number) => {
    const kit = identityKit();
    kit.a.clock.advanceSeconds(seconds);
    return {
      kit,
      run: kit.uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A }),
    };
  };

  it('accepts a session issued exactly 5 minutes ago', async () => {
    const { run } = await linkAfter(300);
    await expect(run).resolves.toEqual({ email: ANA.email, wallet: wallet(1) });
  });

  it('refuses an older session with CHALLENGE_EXPIRED, without touching the provider', async () => {
    const { kit, run } = await linkAfter(301);
    await expectCode(run, 'CHALLENGE_EXPIRED');
    expect(kit.a.identity.calls).toBe(0);
    expect(await kit.a.accountLinks.byUser(ANA.userId)).toBeNull();
    expect(kit.a.audit.events).toEqual([]);
  });

  it('fails closed when the session does not say when it was issued', async () => {
    const { uc, a } = identityKit();
    await expectCode(
      uc.linkAccount.execute({ address: wallet(1), companyId: null }, { accessToken: TOKEN_A }),
      'CHALLENGE_EXPIRED',
    );
    expect(await a.accountLinks.byUser(ANA.userId)).toBeNull();
  });

  it('the issue time travels from the token through authentication', async () => {
    const { uc, a } = identityKit();
    const { token } = await a.tokens.issue({ address: wallet(1), companyId: null }, 3600);
    const actor = await uc.authenticate.execute(token);
    expect(actor.issuedAt).toEqual(START);
  });
});

describe('ExchangeIdentity', () => {
  it('an invalid access token is IDENTITY_INVALID', async () => {
    const { uc, a } = identityKit();
    await expectCode(
      uc.exchangeIdentity.execute({ accessToken: 'unknown-access-token-000000' }),
      'IDENTITY_INVALID',
    );
    expect(a.audit.events).toEqual([]);
  });

  it('a short or missing access token is VALIDATION_ERROR and never reaches the provider', async () => {
    const { uc, a } = identityKit();
    await expectCode(uc.exchangeIdentity.execute({ accessToken: 'short' }), 'VALIDATION_ERROR');
    await expectCode(uc.exchangeIdentity.execute({}), 'VALIDATION_ERROR');
    expect(a.identity.calls).toBe(0);
  });

  it('without a link answers {linked:false,email} and issues no session', async () => {
    const { uc, a } = identityKit();
    let issued = 0;
    const issue = a.tokens.issue.bind(a.tokens);
    a.tokens.issue = async (claims, ttl) => {
      issued++;
      return issue(claims, ttl);
    };
    const res = await uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    expect(res).toEqual({ linked: false, email: ANA.email });
    expect(AuthExchangeResponseSchema.parse(res)).toEqual(res);
    expect(issued).toBe(0);
    expect(await a.accountLinks.byUser(ANA.userId)).toBeNull();
  });

  it('with a link issues a session for the linked wallet, without a company yet', async () => {
    const { uc, a } = identityKit();
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    const res = await uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    expect(AuthExchangeResponseSchema.parse(res)).toEqual(res);
    if (!res.linked) throw new Error('expected a linked account');
    expect(res.email).toBe(ANA.email);
    expect(res.wallet).toBe(wallet(1));
    expect(res.company).toBeNull();
    expect(new Date(res.expiresAt).getTime() - a.clock.now().getTime()).toBe(
      SESSION_TTL_SECONDS * 1000,
    );
    expect(await uc.authenticate.execute(res.token)).toMatchObject({
      address: wallet(1),
      companyId: null,
    });
  });

  it('with a link and a registered company returns it and puts its id in the session', async () => {
    const kit = identityKit();
    const company = await kit.company(2);
    await kit.uc.linkAccount.execute(company.actor, { accessToken: TOKEN_A });
    const res = await kit.uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    if (!res.linked) throw new Error('expected a linked account');
    expect(res.company?.id).toBe(company.id);
    expect(res.company?.wallet).toBe(company.wallet);
    expect(await kit.uc.authenticate.execute(res.token)).toMatchObject({
      address: company.wallet,
      companyId: company.id,
    });
  });

  it('a session from exchange cannot create a new link', async () => {
    const { uc, a } = identityKit();
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    const res = await uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    if (!res.linked) throw new Error('expected a linked account');
    const actor = await uc.authenticate.execute(res.token);
    await expectCode(
      uc.linkAccount.execute(actor, { accessToken: TOKEN_B }),
      'WALLET_ALREADY_LINKED',
    );
    expect(await a.accountLinks.byUser(BETO.userId)).toBeNull();
  });

  it('limits each client, and one client never blocks another', async () => {
    const { uc, a } = identityKit();
    const input = { accessToken: TOKEN_A };
    for (let i = 0; i < EXCHANGE_CLIENT_RATE.max; i++) {
      await uc.exchangeIdentity.execute(input, { clientId: 'client-1' });
    }
    const calls = a.identity.calls;
    await expectCode(uc.exchangeIdentity.execute(input, { clientId: 'client-1' }), 'RATE_LIMITED');
    expect(a.identity.calls).toBe(calls);
    await uc.exchangeIdentity.execute(input, { clientId: 'client-2' });
    a.clock.advanceSeconds(EXCHANGE_CLIENT_RATE.windowSeconds);
    await uc.exchangeIdentity.execute(input, { clientId: 'client-1' });
  });

  it('callers without a client id share one bounded bucket apart from known clients', async () => {
    const { uc } = identityKit();
    const input = { accessToken: TOKEN_A };
    for (let i = 0; i < EXCHANGE_UNKNOWN_CLIENT_RATE.max; i++) {
      await uc.exchangeIdentity.execute(input);
    }
    await expectCode(uc.exchangeIdentity.execute(input, { clientId: '' }), 'RATE_LIMITED');
    await uc.exchangeIdentity.execute(input, { clientId: 'client-1' });
  });

  it('a provider failure is not reported as an invalid identity', async () => {
    const { uc, a } = identityKit();
    a.identity.unavailable = true;
    await expect(uc.exchangeIdentity.execute({ accessToken: TOKEN_A })).rejects.not.toBeInstanceOf(
      DomainError,
    );
  });
});

describe('LinkAccount', () => {
  it('requires the Pronto session', async () => {
    const { uc, a } = identityKit();
    await expectCode(uc.linkAccount.execute(null, { accessToken: TOKEN_A }), 'UNAUTHENTICATED');
    expect(a.identity.calls).toBe(0);
  });

  it('links the identity to the wallet of the session, never to one from the body', async () => {
    const { uc, a } = identityKit();
    const res = await uc.linkAccount.execute(signedIn(1), {
      accessToken: TOKEN_A,
      wallet: wallet(9),
    });
    expect(res).toEqual({ email: ANA.email, wallet: wallet(1) });
    expect(AuthLinkResponseSchema.parse(res)).toEqual(res);
    expect(await a.accountLinks.byUser(ANA.userId)).toEqual({
      userId: ANA.userId,
      wallet: wallet(1),
      createdAt: a.clock.now(),
    });
    expect(await a.accountLinks.byWallet(wallet(9))).toBeNull();
  });

  it('an invalid access token is IDENTITY_INVALID and stores nothing', async () => {
    const { uc, a } = identityKit();
    await expectCode(
      uc.linkAccount.execute(signedIn(1), { accessToken: 'unknown-access-token-000000' }),
      'IDENTITY_INVALID',
    );
    expect(await a.accountLinks.byWallet(wallet(1))).toBeNull();
  });

  it('the same pair again is idempotent and keeps the first link', async () => {
    const { uc, a } = identityKit();
    const first = await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    const stored = await a.accountLinks.byUser(ANA.userId);
    a.clock.advanceSeconds(120);
    expect(await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A })).toEqual(first);
    expect(await a.accountLinks.byUser(ANA.userId)).toEqual(stored);
  });

  it('a user linked to another wallet is ACCOUNT_ALREADY_LINKED and the link does not move', async () => {
    const { uc, a } = identityKit();
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    await expectCode(
      uc.linkAccount.execute(signedIn(2), { accessToken: TOKEN_A }),
      'ACCOUNT_ALREADY_LINKED',
    );
    expect((await a.accountLinks.byUser(ANA.userId))?.wallet).toBe(wallet(1));
    expect(await a.accountLinks.byWallet(wallet(2))).toBeNull();
  });

  it('a wallet linked to another user is WALLET_ALREADY_LINKED and the link stays', async () => {
    const { uc, a } = identityKit();
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    await expectCode(
      uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_B }),
      'WALLET_ALREADY_LINKED',
    );
    expect((await a.accountLinks.byWallet(wallet(1)))?.userId).toBe(ANA.userId);
    expect(await a.accountLinks.byUser(BETO.userId)).toBeNull();
  });

  it('losing a race against the same pair still succeeds', async () => {
    const { uc, a } = identityKit();
    const insert = a.accountLinks.insert.bind(a.accountLinks);
    a.accountLinks.insert = async (link) => {
      await insert(link);
      await insert(link);
    };
    expect(await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A })).toEqual({
      email: ANA.email,
      wallet: wallet(1),
    });
  });

  it.each([
    ['ACCOUNT_ALREADY_LINKED', { userId: ANA.userId, wallet: wallet(2) }],
    ['WALLET_ALREADY_LINKED', { userId: BETO.userId, wallet: wallet(1) }],
  ])('losing a race against another pair keeps %s', async (code, winner) => {
    const { uc, a } = identityKit();
    const insert = a.accountLinks.insert.bind(a.accountLinks);
    a.accountLinks.insert = async (link) => {
      await insert({ ...winner, createdAt: link.createdAt });
      await insert(link);
    };
    await expectCode(uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A }), code);
  });

  it('is rate limited per signed wallet', async () => {
    const { uc, a } = identityKit();
    for (let i = 0; i < LINK_WALLET_RATE.max; i++) {
      await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    }
    const calls = a.identity.calls;
    await expectCode(uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A }), 'RATE_LIMITED');
    expect(a.identity.calls).toBe(calls);
    await uc.linkAccount.execute(signedIn(2), { accessToken: TOKEN_B });
    a.clock.advanceSeconds(LINK_WALLET_RATE.windowSeconds);
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
  });
});

describe('identity audit', () => {
  it('records link and exchange without access tokens, session tokens or emails', async () => {
    const kit = identityKit();
    const company = await kit.company(3);
    await kit.uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    await kit.uc.linkAccount.execute(company.actor, { accessToken: TOKEN_A });
    const res = await kit.uc.exchangeIdentity.execute({ accessToken: TOKEN_A });
    if (!res.linked) throw new Error('expected a linked account');

    const events = kit.a.audit.events.filter((e) => e.kind.startsWith('auth.'));
    expect(events).toEqual([
      {
        kind: 'auth.exchange',
        actorCompanyId: null,
        subject: ANA.userId,
        data: { linked: false },
      },
      {
        kind: 'auth.link',
        actorCompanyId: company.id,
        subject: company.wallet,
        data: { userId: ANA.userId, created: true },
      },
      {
        kind: 'auth.exchange',
        actorCompanyId: company.id,
        subject: company.wallet,
        data: { userId: ANA.userId, linked: true },
      },
    ]);
    const dump = JSON.stringify(kit.a.audit.events);
    for (const secret of [TOKEN_A, res.token, ANA.email]) expect(dump).not.toContain(secret);
  });

  it('marks an idempotent repeat as not created', async () => {
    const { uc, a } = identityKit();
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    await uc.linkAccount.execute(signedIn(1), { accessToken: TOKEN_A });
    expect(a.audit.events.map((e) => e.data?.created)).toEqual([true, false]);
  });
});
