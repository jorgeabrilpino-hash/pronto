import { z } from 'zod';

/**
 * A signed-in email or Google identity that still has no wallet. It is kept in
 * sessionStorage only until the wallet is joined (or the person gives up).
 */
const PendingIdentitySchema = z.object({
  accessToken: z.string().min(1),
  email: z.string(),
});
export type PendingIdentity = z.infer<typeof PendingIdentitySchema>;

const KEY = 'pronto.identity';

/** Used when storage is blocked: the identity then lasts only for this load. */
let memory: PendingIdentity | null = null;

export const pendingIdentity = {
  load(): PendingIdentity | null {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return memory;
      const parsed = PendingIdentitySchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
      sessionStorage.removeItem(KEY);
      return null;
    } catch {
      return memory;
    }
  },
  save(identity: PendingIdentity): void {
    memory = identity;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(identity));
    } catch {
      // Storage blocked: `memory` holds it.
    }
  },
  clear(): void {
    memory = null;
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Storage blocked: nothing was written.
    }
  },
};
