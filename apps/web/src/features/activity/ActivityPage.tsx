import type { Profile } from '@pronto/shared';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconClock, IconExternal } from '@/components/icons';
import { explorerUrl } from '@/components/NetworkSheet';
import { Screen } from '@/components/Screen';
import { useInvoices } from '@/features/invoices/useInvoices';
import { canBuy, canSupply, profileOf } from '@/features/shell/centralAction';
import { formatDate } from '@/lib/format';
import { formatAmount } from '@/lib/money';
import { buildMovements, type Movement } from '@/lib/movements';
import { FilterPills } from './FilterPills';

type Filter = 'all' | 'money';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'money', label: 'Dinero' },
];

const EFFECT: Record<Movement['direction'], { sign: string; spoken: string; className: string }> = {
  in: { sign: '+', spoken: 'Entran ', className: 'font-bold text-green' },
  out: { sign: '−', spoken: 'Salen ', className: 'font-bold text-ink' },
  none: { sign: '', spoken: '', className: 'font-semibold text-muted' },
};

const timeFormat = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Calendar day in the reader's time zone, as "YYYY-MM-DD". */
function dayKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function dayLabel(key: string, now: Date = new Date()): string {
  if (key === dayKey(now)) return 'Hoy';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (key === dayKey(yesterday)) return 'Ayer';
  return formatDate(key);
}

/** Keeps the incoming order (newest first). */
function groupByDay(movements: Movement[]): Array<[string, Movement[]]> {
  const days = new Map<string, Movement[]>();
  for (const movement of movements) {
    const key = dayKey(new Date(movement.at));
    const list = days.get(key);
    if (list) list.push(movement);
    else days.set(key, [movement]);
  }
  return [...days];
}

/** Money always shows at least two decimals; extra ones are never rounded away. */
function twoDecimals(value: string): string {
  const text = formatAmount(value);
  return text.includes(',') ? text : `${text},00`;
}

function MovementRow({ movement: m }: { movement: Movement }) {
  const effect = EFFECT[m.direction];
  const amount = twoDecimals(m.amount);
  return (
    <li className="overflow-hidden rounded-card border-2 border-ink bg-card">
      <Link
        to={m.href}
        className="flex min-h-[72px] items-start justify-between gap-3 p-3 active:bg-pressed"
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{m.title}</span>
          <span className="tabular text-sm text-muted">
            {m.counterpart} · {m.invoiceRef}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="sr-only">{`${effect.spoken}${amount.replace(/\s/g, '')} USDC`}</span>
          <span aria-hidden="true" className={`tabular ${effect.className}`}>
            {`${effect.sign}${amount} USDC`}
          </span>
          <time dateTime={m.at} className="tabular text-sm text-muted">
            {timeFormat.format(new Date(m.at))}
          </time>
        </span>
      </Link>
      {m.txHash ? (
        <a
          href={explorerUrl(m.txHash)}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-1.5 border-t-2 border-ink px-3 text-sm font-semibold underline underline-offset-4 active:bg-pressed"
        >
          Ver en la red
          <span className="sr-only">{`: ${m.title}, ${m.invoiceRef}`}</span>
          <IconExternal size={16} />
        </a>
      ) : null}
    </li>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <span className="sr-only">Cargando actividad</span>
      {[0, 1, 2].map((n) => (
        <div key={n} className="hatch-light h-[72px] rounded-card border-2 border-ink bg-card" />
      ))}
    </div>
  );
}

function Empty({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <IconClock size={32} />
      <p className="text-muted">{text}</p>
      {children}
    </div>
  );
}

function History({ movements, profile }: { movements: Movement[]; profile: Profile }) {
  const [filter, setFilter] = useState<Filter>('all');

  if (movements.length === 0) {
    const supplier = canSupply(profile);
    return (
      <Empty text="Aún no hay movimientos.">
        <LinkButton variant="secondary" to={supplier ? '/facturas/nueva' : '/mi-codigo'}>
          {supplier ? 'Nueva factura' : 'Compartir mi código'}
        </LinkButton>
      </Empty>
    );
  }

  const shown = filter === 'money' ? movements.filter((m) => m.direction !== 'none') : movements;

  return (
    <>
      <FilterPills
        label="Filtrar actividad"
        options={FILTERS}
        value={filter}
        onChange={setFilter}
      />
      {shown.length === 0 ? (
        <Empty text="Todavía no entra ni sale dinero.">
          <Button variant="secondary" onClick={() => setFilter('all')}>
            Ver todo
          </Button>
        </Empty>
      ) : (
        groupByDay(shown).map(([day, list]) => (
          <section key={day} aria-labelledby={`day-${day}`} className="flex flex-col gap-2">
            <h2 id={`day-${day}`} className="label text-muted">
              {dayLabel(day)}
            </h2>
            <ul className="flex flex-col gap-3">
              {list.map((m) => (
                <MovementRow key={m.id} movement={m} />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

/** Root tab: what happened with every invoice, newest first, grouped by day. */
export function ActivityPage() {
  const session = useSession();
  const profile = profileOf(session?.company);
  const supplier = useInvoices('supplier');
  const buyer = useInvoices('buyer');

  const sides = [...(canSupply(profile) ? [supplier] : []), ...(canBuy(profile) ? [buyer] : [])];
  const loading = sides.some((q) => q.isPending);
  const failed = sides.filter((q) => q.isError);
  // A history with one side missing would mislead, so it waits for both.
  const ready = sides.every((q) => q.data !== undefined);

  return (
    <Screen title="Actividad" back={false}>
      {loading ? <Skeleton /> : null}
      {!loading && failed.length > 0 ? (
        <ErrorNotice
          error={failed[0]?.error}
          onAction={() => {
            for (const q of failed) void q.refetch();
          }}
        />
      ) : null}
      {ready ? (
        <History
          profile={profile}
          movements={buildMovements(
            canSupply(profile) ? (supplier.data ?? []) : [],
            canBuy(profile) ? (buyer.data ?? []) : [],
          )}
        />
      ) : null}
    </Screen>
  );
}
