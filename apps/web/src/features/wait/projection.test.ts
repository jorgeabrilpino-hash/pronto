import { describe, expect, it } from 'vitest';
import { parseMoney } from '@/lib/money';
import { type CashMovement, HORIZON_DAYS, localToday, project, scenarios } from './projection';

const TODAY = '2026-11-29';
const m = parseMoney;
const income = (date: string, amount: string): CashMovement => ({
  date,
  amount: m(amount),
  kind: 'income',
});
const expense = (date: string, amount: string): CashMovement => ({
  date,
  amount: m(amount),
  kind: 'expense',
});
const input = (cash: string, reserve: string, movements: CashMovement[] = []) => ({
  today: TODAY,
  cash: m(cash),
  reserve: m(reserve),
  movements,
});

describe('wait projection', () => {
  it('never drops when the balance stays at or above the reserve', () => {
    // Landing exactly on the reserve is still safe.
    expect(project(input('1000', '400', [expense('2026-12-01', '600')]))).toEqual({
      status: 'never_drops',
    });
  });

  it('gives the last safe date, the first drop date and how much is missing', () => {
    const result = project(
      input('1000', '300', [expense('2026-12-15', '500'), expense('2027-01-05', '300.01')]),
    );
    expect(result).toEqual({
      status: 'drops',
      lastSafeDate: '2027-01-04',
      dropDate: '2027-01-05',
      shortfall: m('100.01'),
    });
  });

  it('says it is already below today', () => {
    expect(project(input('100', '300', [income('2026-12-01', '900')]))).toEqual({
      status: 'already_below',
      shortfall: m('200'),
    });
  });

  it("counts today's expenses as already below", () => {
    expect(project(input('500', '300', [expense(TODAY, '250')]))).toEqual({
      status: 'already_below',
      shortfall: m('50'),
    });
  });

  it('subtracts same-day expenses before incomes, whatever the order typed', () => {
    const day = '2026-12-10';
    const pair = [income(day, '500'), expense(day, '400')];
    const expected = {
      status: 'drops',
      lastSafeDate: '2026-12-09',
      dropDate: day,
      shortfall: m('100'),
    };
    expect(project(input('500', '200', pair))).toEqual(expected);
    expect(project(input('500', '200', [...pair].reverse()))).toEqual(expected);
  });

  it('counts an income from an earlier day', () => {
    expect(
      project(input('100', '100', [expense('2026-12-03', '50'), income('2026-12-02', '50')])),
    ).toEqual({ status: 'never_drops' });
  });

  it('looks 120 days ahead, ignoring past and later movements', () => {
    expect(HORIZON_DAYS).toBe(120);
    // 2026-11-29 + 120 days = 2027-03-29.
    expect(project(input('10', '0', [expense('2027-03-29', '11')]))).toMatchObject({
      status: 'drops',
      dropDate: '2027-03-29',
    });
    expect(
      project(input('10', '0', [expense('2027-03-30', '11'), expense('2026-11-28', '11')])),
    ).toEqual({ status: 'never_drops' });
  });

  it('adds a second scenario with incomes 30 % lower, in integer math', () => {
    const data = input('100', '0', [income('2026-12-01', '1000'), expense('2026-12-05', '900')]);
    const { declared, lower } = scenarios(data);
    expect(declared).toEqual({ status: 'never_drops' });
    // 100 + 700 - 900 = -100.
    expect(lower).toEqual({
      status: 'drops',
      lastSafeDate: '2026-12-04',
      dropDate: '2026-12-05',
      shortfall: m('100'),
    });
  });

  it('rounds the reduced income down to the smallest unit', () => {
    // 70 % of 0.0000001 floors to 0.
    const data = input('0', '0', [
      income('2026-12-01', '0.0000001'),
      expense('2026-12-02', '0.0000001'),
    ]);
    expect(scenarios(data).lower).toMatchObject({ status: 'drops', shortfall: 1n });
  });

  it('reads today from the local calendar, not from UTC', () => {
    expect(localToday(new Date(2026, 10, 29, 23, 30))).toBe('2026-11-29');
  });
});
