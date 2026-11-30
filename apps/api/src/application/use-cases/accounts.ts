import {
  AuthExchangeResponseSchema,
  AuthLinkResponseSchema,
  DomainError,
  IdentityTokenRequestSchema,
  type z,
} from '@pronto/shared';
import type {
  AccountLinkRepository,
  AuditLog,
  Clock,
  CompanyRepository,
  Identity,
  IdentityProvider,
  RateLimiter,
  TokenService,
} from '../ports';
import { type ChallengeContext, SESSION_TTL_SECONDS } from './auth';
import {
  type Actor,
  enforceRateLimit,
  parseInput,
  parseOutput,
  requireActor,
  toCompanyDto,
} from './shared';

/**
 * Email and Google sign-in (spec S2, S3). The identity lives in Supabase Auth; Pronto only
 * stores which wallet it belongs to. A link is created while the caller holds the Pronto
 * session of that wallet, and it is never moved or deleted here. For that reason a session
 * issued by the exchange cannot create a new link: its wallet already has one.
 * Because a link is permanent, the session must also have been signed in the last minutes.
 * Audit entries never carry access tokens, session tokens or emails.
 */

/** A link needs a session signed at most this long ago (S1). */
export const LINK_SESSION_MAX_AGE_SECONDS = 300;

/** An old session, or one that does not say when it was signed, must sign again. */
function requireFreshSession(actor: Actor, now: Date): void {
  const { issuedAt } = actor;
  if (
    issuedAt === undefined ||
    now.getTime() - issuedAt.getTime() > LINK_SESSION_MAX_AGE_SECONDS * 1000
  ) {
    throw new DomainError('CHALLENGE_EXPIRED', 'Sign again to link the account');
  }
}

/** Exchange is public: one caller IP gets the same budget as the challenge, on its own key. */
export const EXCHANGE_CLIENT_RATE = { windowSeconds: 60, max: 10 } as const;
/** Shared bucket for callers with no client id; it never affects identified clients. */
export const EXCHANGE_UNKNOWN_CLIENT_RATE = { windowSeconds: 60, max: 100 } as const;
/** Keyed on the wallet of the session, so only its owner can spend it. */
export const LINK_WALLET_RATE = { windowSeconds: 60, max: 10 } as const;

async function requireIdentity(provider: IdentityProvider, accessToken: string): Promise<Identity> {
  const identity = await provider.verify(accessToken);
  if (identity === null) throw new DomainError('IDENTITY_INVALID');
  return identity;
}

/** Public. Turns an identity token into the Pronto session of its linked wallet, if any. */
export class ExchangeIdentity {
  constructor(
    private readonly deps: {
      identity: IdentityProvider;
      accountLinks: AccountLinkRepository;
      tokens: TokenService;
      companies: CompanyRepository;
      rateLimiter: RateLimiter;
      audit: AuditLog;
    },
  ) {}

  /** `context.clientId` must come from the HTTP adapter, never from the body. */
  async execute(
    input: unknown,
    context: ChallengeContext = {},
  ): Promise<z.output<typeof AuthExchangeResponseSchema>> {
    const { accessToken } = parseInput(IdentityTokenRequestSchema, input);
    const known = context.clientId !== undefined && context.clientId !== '';
    const rate = known ? EXCHANGE_CLIENT_RATE : EXCHANGE_UNKNOWN_CLIENT_RATE;
    await enforceRateLimit(
      this.deps.rateLimiter,
      known ? `exchange:client:${context.clientId}` : 'exchange:unknown',
      rate.windowSeconds,
      rate.max,
    );

    const { userId, email } = await requireIdentity(this.deps.identity, accessToken);
    const link = await this.deps.accountLinks.byUser(userId);
    if (link === null) {
      await this.deps.audit.record({
        kind: 'auth.exchange',
        actorCompanyId: null,
        subject: userId,
        data: { linked: false },
      });
      return parseOutput(AuthExchangeResponseSchema, { linked: false, email });
    }

    const company = await this.deps.companies.byWallet(link.wallet);
    const { token, expiresAt } = await this.deps.tokens.issue(
      { address: link.wallet, companyId: company?.id ?? null },
      SESSION_TTL_SECONDS,
    );
    await this.deps.audit.record({
      kind: 'auth.exchange',
      actorCompanyId: company?.id ?? null,
      subject: link.wallet,
      data: { userId, linked: true },
    });
    return parseOutput(AuthExchangeResponseSchema, {
      linked: true,
      email,
      wallet: link.wallet,
      token,
      expiresAt: expiresAt.toISOString(),
      company: company === null ? null : toCompanyDto(company),
    });
  }
}

/**
 * Needs the Pronto session, which proves the wallet signature. The wallet is always the one
 * of the session; the body only carries the identity token.
 */
export class LinkAccount {
  constructor(
    private readonly deps: {
      identity: IdentityProvider;
      accountLinks: AccountLinkRepository;
      companies: CompanyRepository;
      rateLimiter: RateLimiter;
      audit: AuditLog;
      clock: Clock;
    },
  ) {}

  async execute(
    actor: Actor | null,
    input: unknown,
  ): Promise<z.output<typeof AuthLinkResponseSchema>> {
    const session = requireActor(actor);
    requireFreshSession(session, this.deps.clock.now());
    const { address } = session;
    const { accessToken } = parseInput(IdentityTokenRequestSchema, input);
    await enforceRateLimit(
      this.deps.rateLimiter,
      `link:wallet:${address}`,
      LINK_WALLET_RATE.windowSeconds,
      LINK_WALLET_RATE.max,
    );

    const { userId, email } = await requireIdentity(this.deps.identity, accessToken);
    const created = await this.link(userId, address);
    const company = await this.deps.companies.byWallet(address);
    await this.deps.audit.record({
      kind: 'auth.link',
      actorCompanyId: company?.id ?? null,
      subject: address,
      data: { userId, created },
    });
    return parseOutput(AuthLinkResponseSchema, { email, wallet: address });
  }

  /** True when this call created the link, false when the same pair already existed. */
  private async link(userId: string, wallet: string): Promise<boolean> {
    if (await this.alreadyLinked(userId, wallet)) return false;
    try {
      await this.deps.accountLinks.insert({ userId, wallet, createdAt: this.deps.clock.now() });
      return true;
    } catch (err) {
      // A concurrent request won. The same pair is still a success; anything else keeps `err`.
      const winner = await this.deps.accountLinks.byUser(userId).catch(() => null);
      if (winner?.wallet === wallet) return false;
      throw err;
    }
  }

  private async alreadyLinked(userId: string, wallet: string): Promise<boolean> {
    const mine = await this.deps.accountLinks.byUser(userId);
    if (mine !== null) {
      if (mine.wallet === wallet) return true;
      throw new DomainError('ACCOUNT_ALREADY_LINKED');
    }
    if ((await this.deps.accountLinks.byWallet(wallet)) !== null) {
      throw new DomainError('WALLET_ALREADY_LINKED');
    }
    return false;
  }
}
