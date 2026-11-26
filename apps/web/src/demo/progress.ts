import {
  IsoDateTimeSchema,
  MoneySchema,
  OfferIdHexSchema,
  RucSchema,
  StellarAddressSchema,
} from '@pronto/shared';
import { z } from 'zod';

/**
 * What a retry needs and the server cannot tell it. Companies and invoices are not here:
 * they are always read back from the API, so nothing is registered or sent twice.
 * No secret is ever stored here.
 */
export const DEMO_PROGRESS_STORAGE = 'pronto.demo.progress';

/** The partner's reservation, saved before it is signed so a retry reuses the same offer id. */
const ReservationSchema = z.object({
  offerIdHex: OfferIdHexSchema,
  netAmount: MoneySchema,
  expiresAt: IsoDateTimeSchema,
  txHash: z.string().optional(),
  /** When it was last handed to the network (epoch ms). */
  submittedAt: z.number().optional(),
});

const ProgressSchema = z.object({
  /** My demo address: progress of other accounts is ignored. */
  owner: StellarAddressSchema,
  ruc: z.object({ me: RucSchema, partner: RucSchema }),
  reservation: ReservationSchema.optional(),
  done: z.boolean(),
});

export type Reservation = z.infer<typeof ReservationSchema>;
export type DemoProgress = z.infer<typeof ProgressSchema>;

/** Used when storage is blocked: progress then lasts only for this load. */
let memory: string | null = null;

export function loadProgress(owner: string): DemoProgress | null {
  let raw = memory;
  try {
    raw = localStorage.getItem(DEMO_PROGRESS_STORAGE) ?? memory;
  } catch {
    // Storage blocked.
  }
  if (!raw) return null;
  try {
    const parsed = ProgressSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.owner === owner ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveProgress(progress: DemoProgress): void {
  memory = JSON.stringify(progress);
  try {
    localStorage.setItem(DEMO_PROGRESS_STORAGE, memory);
  } catch {
    // Storage blocked: `memory` keeps it.
  }
}

export function clearProgress(): void {
  memory = null;
  try {
    localStorage.removeItem(DEMO_PROGRESS_STORAGE);
  } catch {
    // Storage blocked: nothing was saved there.
  }
}
