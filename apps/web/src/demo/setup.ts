import type { Company, Invoice, Offer } from '@pronto/shared';
import { withToken } from '@/api/client';
import { api } from '@/api/endpoints';
import { ApiError, isApiError, NetworkError } from '@/api/errors';
import type { Session } from '@/api/session';
import { assertChallenge } from '@/chain/challenge';
import { activateUsdc, getFunds, getTestUsdc, type Signer } from '@/chain/funds';
import { ChainError, runOperation } from '@/chain/operation';
import { env } from '@/lib/env';
import { parseMoney } from '@/lib/money';
import { rucFrom } from '@/lib/ruc';
import { assertTestnet, createDemoKeys, demoSigner } from '@/wallet/demo';
import { type DemoProgress, loadProgress, type Reservation, saveProgress } from './progress';

export { activeDemoSession, enterDemo, resetDemo } from './mode';

export const DEMO_STEPS = [
  { id: 'accounts', label: 'Creando dos cuentas de prueba' },
  { id: 'funds', label: 'Poniendo dinero de prueba' },
  { id: 'companies', label: 'Registrando las empresas demo' },
  { id: 'invoices', label: 'Preparando facturas de ejemplo' },
  { id: 'offer', label: 'Reservando una oferta en la red' },
  { id: 'enter', label: 'Entrando' },
] as const;

export type DemoStepId = (typeof DEMO_STEPS)[number]['id'];
type Emit = (step: DemoStepId) => void;

const NAMES = { me: 'Demo Taller Andino SAC', partner: 'Socio Demo Distribuidora SAC' };
const SECTOR = 'Demostración';
const SERIES = 'F001';
/** The partner bills me: it stays waiting for my confirmation. */
const TO_CONFIRM = { number: '101', amount: '40' };
/** I bill the partner, who confirms it and reserves an offer I can collect. */
const TO_COLLECT = { number: '201', amount: '30' };
const DISCOUNT_BPS = 150;
const VALIDITY_DAYS = 7;
/** Below this an account asks for test USDC. */
const MIN_USDC = parseMoney('50');
/** A transaction built with setTimeout(180) can no longer be applied after this. */
const TX_WINDOW_MS = 200_000;
const RUC_ATTEMPTS = 3;
const RESERVED: ReadonlyArray<Offer['chainStatus']> = ['open', 'accepted', 'reclaimed'];

interface Account {
  address: string;
  sign: Signer;
}

/** An account signed in to the API. Its token is only ever borrowed for single calls. */
interface Member extends Account {
  token: string;
  company: Company;
}

const as = <T>(member: { token: string }, call: () => T): T => withToken(member.token, call);

function randomRuc(): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  return rucFrom(`20${String(n % 100_000_000).padStart(8, '0')}`);
}

/** Challenge and signature. The session store is not touched. */
async function openSession({ address, sign }: Account): Promise<Session> {
  const challenge = await api.challenge(address);
  if (!env.useMocks) assertChallenge(challenge.challengeXdr, challenge.nonce, address);
  const signed = await sign(challenge.challengeXdr, address);
  const res = await api.verify(address, signed);
  return { address, token: res.token, expiresAt: res.expiresAt, company: res.company };
}

/** Friendbot XLM and the USDC trustline (`activateUsdc` funds an unknown account first). */
async function ensureTrustline({ address, sign }: Account): Promise<void> {
  if ((await getFunds(address)).usdc === null) await activateUsdc(address, sign);
}

/** Reading the balance first means a purchase that did arrive is not repeated. */
async function ensureUsdc({ address, sign }: Account): Promise<void> {
  if (parseMoney((await getFunds(address)).usdc ?? '0') < MIN_USDC) {
    await getTestUsdc(address, sign);
  }
}

/** The sign-in says whether the company exists, so it is never registered twice. */
async function ensureCompany(
  account: Account,
  who: keyof typeof NAMES,
  progress: DemoProgress,
): Promise<Member> {
  const session = await openSession(account);
  const member = (company: Company): Member => ({ ...account, token: session.token, company });
  if (session.company) return member(session.company);
  for (let attempt = 1; ; attempt++) {
    try {
      const company = await as(session, () =>
        api.registerCompany({
          ruc: progress.ruc[who],
          legalName: NAMES[who],
          sector: SECTOR,
          profile: 'both',
        }),
      );
      return member(company);
    } catch (error) {
      if (!isApiError(error, 'RUC_TAKEN') || attempt >= RUC_ATTEMPTS) throw error;
      progress.ruc[who] = randomRuc();
      saveProgress(progress);
    }
  }
}

async function uploadDocument(owner: Member, number: string): Promise<string> {
  const bytes = new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8"?><Invoice><ID>${SERIES}-${number}</ID><Note>Documento de demostración, sin valor.</Note></Invoice>`,
  );
  const slot = await as(owner, () =>
    api.uploadUrl({ kind: 'xml', mime: 'application/xml', sizeBytes: bytes.byteLength }),
  );
  let res: Response;
  try {
    res = await fetch(slot.uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'application/xml' },
      body: bytes,
    });
  } catch {
    throw new NetworkError();
  }
  if (!res.ok) throw new ApiError('ATTACHMENT_INVALID', res.status);
  await as(owner, () => api.completeUpload(slot.attachmentId));
  return slot.attachmentId;
}

const isoDay = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Looks the invoice up before sending it: a lost answer never creates a second one. */
async function ensureInvoice(
  supplier: Member,
  buyer: Member,
  sample: { number: string; amount: string },
): Promise<Invoice> {
  const sent = (await as(supplier, () => api.invoices('supplier'))).find(
    (i) =>
      i.series === SERIES &&
      i.number === sample.number &&
      i.buyer.id === buyer.company.id &&
      i.status !== 'cancelled',
  );
  if (sent) return sent;
  const attachmentId = await uploadDocument(supplier, sample.number);
  return as(supplier, () =>
    api.sendInvoice({
      buyerCompanyId: buyer.company.id,
      series: SERIES,
      number: sample.number,
      faceAmount: sample.amount,
      currency: 'USDC',
      issueDate: isoDay(-1),
      dueDate: isoDay(25),
      attachmentIds: [attachmentId],
    }),
  );
}

const notExpired = (expiresAt: string) => Date.parse(expiresAt) > Date.now();

/**
 * The partner reserves the offer on chain. The offer id is saved before signing and reused
 * by every retry: the contract refuses a repeated id, so the net is never reserved twice.
 */
async function ensureReservation(
  partner: Member,
  me: Member,
  invoiceId: string,
  progress: DemoProgress,
): Promise<void> {
  const invoice = await as(partner, () => api.invoice(invoiceId));
  if (invoice.offer && RESERVED.includes(invoice.offer.chainStatus)) return;

  /** The server reads the network: only its answer counts. */
  const reconcile = (offerIdHex: string, txHash?: string) =>
    as(partner, () => api.reconcileOffer(offerIdHex, txHash));

  let draft: Reservation | undefined = progress.reservation;
  let discarded: string | undefined;
  if (draft) {
    const known = await reconcile(draft.offerIdHex, draft.txHash).catch((error: unknown) => {
      if (isApiError(error, 'INVOICE_NOT_FOUND')) return null;
      throw error;
    });
    if (known && RESERVED.includes(known.chainStatus)) return;
    const dead = !known || known.chainStatus === 'failed' || !notExpired(draft.expiresAt);
    // While a sent transaction may still land, only the same offer id may be sent again.
    const mayStillLand =
      draft.submittedAt !== undefined && Date.now() - draft.submittedAt < TX_WINDOW_MS;
    if (!known || (dead && !mayStillLand)) {
      discarded = draft.offerIdHex;
      draft = undefined;
    }
  }

  if (!draft) {
    const waiting = invoice.offer;
    if (
      waiting?.chainStatus === 'pending' &&
      waiting.offerIdHex !== discarded &&
      notExpired(waiting.expiresAt)
    ) {
      // The answer to an earlier draft was lost: it is still the one the server expects.
      draft = waiting;
    } else {
      const prepared = await as(partner, () =>
        api.draftOffer(invoiceId, { discountBps: DISCOUNT_BPS, validityDays: VALIDITY_DAYS }),
      );
      if (prepared.supplierWallet !== me.address) throw new ChainError('failed');
      draft = prepared;
    }
  }

  const earlier = draft === progress.reservation ? progress.reservation?.txHash : undefined;
  const reservation: Reservation = {
    offerIdHex: draft.offerIdHex,
    netAmount: draft.netAmount,
    expiresAt: draft.expiresAt,
    // An earlier send of this same offer may be the one that landed: keep its evidence.
    ...(earlier ? { txHash: earlier } : {}),
    submittedAt: Date.now(),
  };
  progress.reservation = reservation;
  saveProgress(progress);

  let hash: string;
  try {
    hash = await runOperation(
      {
        kind: 'create',
        address: partner.address,
        offerIdHex: reservation.offerIdHex,
        buyer: partner.address,
        supplier: me.address,
        face: parseMoney(TO_COLLECT.amount),
        net: parseMoney(reservation.netAmount),
        expiresAt: reservation.expiresAt,
      },
      (_step, txHash) => {
        if (!txHash) return;
        reservation.txHash = txHash;
        saveProgress(progress);
      },
      partner.sign,
    );
  } catch (error) {
    // The call failed, but the network may still hold the reservation.
    const after = await reconcile(reservation.offerIdHex, reservation.txHash).catch(() => null);
    if (after && RESERVED.includes(after.chainStatus)) return;
    throw error;
  }
  const offer = await reconcile(reservation.offerIdHex, hash);
  if (!RESERVED.includes(offer.chainStatus)) throw new ChainError('failed', hash);
}

function newProgress(owner: string): DemoProgress {
  return { owner, ruc: { me: randomRuc(), partner: randomRuc() }, done: false };
}

/**
 * Every step first reads what already exists, so running it again after any failure only
 * does what is missing. Accounts are used one after another, never in parallel.
 */
async function run(emit: Emit): Promise<Session> {
  assertTestnet();
  const keys = createDemoKeys();
  const mine: Account = { address: keys.me.publicKey(), sign: demoSigner(keys.me) };
  const theirs: Account = {
    address: keys.partner.publicKey(),
    sign: demoSigner(keys.partner),
  };

  let progress = loadProgress(mine.address) ?? newProgress(mine.address);
  if (progress.done) {
    emit('enter');
    const session = await openSession(mine);
    if (session.company) return session;
    // The server no longer knows this demo: seed it again.
    progress = newProgress(mine.address);
  }
  saveProgress(progress);

  emit('accounts');
  await ensureTrustline(mine);
  await ensureTrustline(theirs);

  emit('funds');
  await ensureUsdc(mine);
  await ensureUsdc(theirs);

  emit('companies');
  const me = await ensureCompany(mine, 'me', progress);
  const partner = await ensureCompany(theirs, 'partner', progress);

  emit('invoices');
  await ensureInvoice(partner, me, TO_CONFIRM);
  const toCollect = await ensureInvoice(me, partner, TO_COLLECT);
  if (toCollect.status === 'sent') await as(partner, () => api.confirmInvoice(toCollect.id));

  emit('offer');
  await ensureReservation(partner, me, toCollect.id, progress);

  emit('enter');
  const session = await openSession(mine);
  saveProgress({ ...progress, done: true });
  return session;
}

const listeners = new Set<Emit>();
let current: DemoStepId | null = null;
let running: Promise<Session> | null = null;

/** One run across tabs too, where the browser can lock. */
async function exclusive(job: () => Promise<Session>): Promise<Session> {
  const locks = globalThis.navigator?.locks;
  return locks ? await locks.request('pronto-demo', job) : job();
}

/**
 * Creates the demo, resumes it, or just signs in to a finished one. Resolves with my
 * session without storing it: the caller decides whether to enter (`enterDemo`).
 * Calls made while one is running share it.
 */
export function prepareDemo(onStep?: Emit): Promise<Session> {
  if (onStep) {
    listeners.add(onStep);
    if (current) onStep(current);
  }
  running ??= exclusive(() =>
    run((step) => {
      current = step;
      for (const listener of listeners) listener(step);
    }),
  ).finally(() => {
    running = null;
    current = null;
    listeners.clear();
  });
  return running;
}
