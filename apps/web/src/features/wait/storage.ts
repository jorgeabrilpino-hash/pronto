/** The calculator's data lives only in this browser. Nothing here talks to a server. */
import { isRealDate } from './projection';

export interface DraftMovement {
  id: string;
  date: string;
  /** Canonical decimal string: "1650.5". */
  amount: string;
  kind: 'income' | 'expense';
  label: string;
}

export interface WaitDraft {
  /** Cash and reserve keep what the person typed. */
  cash: string;
  reserve: string;
  movements: DraftMovement[];
}

export const EMPTY_DRAFT: WaitDraft = { cash: '', reserve: '', movements: [] };

/** One draft per account, so a shared device does not show another company's figures. */
export const storageKey = (account: string) => `pronto.wait.v1:${account}`;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function isMovement(value: unknown): value is DraftMovement {
  if (!value || typeof value !== 'object') return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.label === 'string' &&
    (m.kind === 'income' || m.kind === 'expense') &&
    typeof m.date === 'string' &&
    isRealDate(m.date) &&
    typeof m.amount === 'string' &&
    /^\d{1,12}(\.\d{1,2})?$/.test(m.amount)
  );
}

export function loadDraft(key: string): WaitDraft {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY_DRAFT;
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    return {
      cash: text(data?.cash),
      reserve: text(data?.reserve),
      movements: Array.isArray(data?.movements) ? data.movements.filter(isMovement) : [],
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

/** False when this device could not delete the data. */
export function clearDraft(key: string): boolean {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** False when this device could not save; the calculator keeps working in memory. */
export function saveDraft(key: string, draft: WaitDraft): boolean {
  if (!draft.cash && !draft.reserve && draft.movements.length === 0) return clearDraft(key);
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
