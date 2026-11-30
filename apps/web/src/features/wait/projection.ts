/**
 * "How long can I wait?" level 1: a dated walk over the figures the supplier declared.
 * It predicts nothing. Amounts are scaled bigint (see lib/money.ts), never `Number`.
 */
export const HORIZON_DAYS = 120;
/** The cautious scenario keeps this share of every expected income. */
const LOWER_INCOME_PERCENT = 70n;
const DAY_MS = 86_400_000;

export interface CashMovement {
  /** YYYY-MM-DD */
  date: string;
  amount: bigint;
  kind: 'income' | 'expense';
}

export interface ProjectionInput {
  today: string;
  cash: bigint;
  reserve: bigint;
  movements: CashMovement[];
}

export type Projection =
  | { status: 'never_drops' }
  | { status: 'already_below'; shortfall: bigint }
  | { status: 'drops'; lastSafeDate: string; dropDate: string; shortfall: bigint };

/** The calendar day where the person is: in Peru, UTC is already tomorrow every evening. */
export function localToday(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Walks day by day from today. The order of payments inside one day is unknown, so that day's
 * expenses are subtracted before its incomes: an income never covers a same-day expense.
 */
export function project({ today, cash, reserve, movements }: ProjectionInput): Projection {
  if (cash < reserve) return { status: 'already_below', shortfall: reserve - cash };

  let balance = cash;
  for (let day = 0; day <= HORIZON_DAYS; day += 1) {
    const date = addDays(today, day);
    let income = 0n;
    for (const movement of movements) {
      if (movement.date !== date) continue;
      if (movement.kind === 'income') income += movement.amount;
      else balance -= movement.amount;
    }
    if (balance < reserve) {
      const shortfall = reserve - balance;
      if (day === 0) return { status: 'already_below', shortfall };
      return { status: 'drops', lastSafeDate: addDays(date, -1), dropDate: date, shortfall };
    }
    balance += income;
  }
  return { status: 'never_drops' };
}

/** As declared, and with every expected income 30 % lower (rounded down). */
export function scenarios(input: ProjectionInput): { declared: Projection; lower: Projection } {
  const movements = input.movements.map((m) =>
    m.kind === 'income' ? { ...m, amount: (m.amount * LOWER_INCOME_PERCENT) / 100n } : m,
  );
  return { declared: project(input), lower: project({ ...input, movements }) };
}
