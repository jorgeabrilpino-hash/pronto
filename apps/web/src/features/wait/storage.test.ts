import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, EMPTY_DRAFT, loadDraft, saveDraft, type WaitDraft } from './storage';

const KEY = 'pronto.wait.v1:test';
const DRAFT: WaitDraft = {
  cash: '1500,50',
  reserve: '300',
  movements: [{ id: 'a', date: '2026-12-01', amount: '200', kind: 'expense', label: 'Alquiler' }],
};

const broken = () => {
  throw new DOMException('blocked', 'SecurityError');
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('wait calculator storage', () => {
  it('keeps the draft on this device and removes it', () => {
    expect(saveDraft(KEY, DRAFT)).toBe(true);
    expect(loadDraft(KEY)).toEqual(DRAFT);
    expect(clearDraft(KEY)).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(loadDraft(KEY)).toEqual(EMPTY_DRAFT);
  });

  it('stores nothing for an empty draft', () => {
    saveDraft(KEY, DRAFT);
    saveDraft(KEY, EMPTY_DRAFT);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('reports failure instead of throwing when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: broken, setItem: broken, removeItem: broken });
    expect(loadDraft(KEY)).toEqual(EMPTY_DRAFT);
    expect(saveDraft(KEY, DRAFT)).toBe(false);
    expect(clearDraft(KEY)).toBe(false);
  });

  it('ignores corrupted content and unusable movements', () => {
    localStorage.setItem(KEY, '{not json');
    expect(loadDraft(KEY)).toEqual(EMPTY_DRAFT);
    localStorage.setItem(
      KEY,
      JSON.stringify({
        cash: 5,
        reserve: '1',
        movements: [
          null,
          { ...DRAFT.movements[0], amount: 'abc' },
          { ...DRAFT.movements[0], date: '2026-02-30' },
          { ...DRAFT.movements[0], kind: 'gift' },
          DRAFT.movements[0],
        ],
      }),
    );
    expect(loadDraft(KEY)).toEqual({ cash: '', reserve: '1', movements: DRAFT.movements });
  });
});
