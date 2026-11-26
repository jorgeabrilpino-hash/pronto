import { Link } from 'react-router';
import { IconClock } from '@/components/icons';
import { formatMoney, spokenMoney } from '@/features/wallet/format';
import { formatDate } from '@/lib/format';
import type { Movement } from '@/lib/movements';

/** Sign and colour of the effect on the wallet's USDC; never colour alone. */
const FLOW: Record<Movement['direction'], { sign: string; spoken: string; tone: string }> = {
  in: { sign: '+ ', spoken: 'Entra ', tone: 'text-green' },
  out: { sign: '− ', spoken: 'Sale ', tone: 'text-ink' },
  none: { sign: '', spoken: '', tone: 'text-muted' },
};

function Row({ movement: m }: { movement: Movement }) {
  const flow = FLOW[m.direction];
  return (
    <li className="border-b border-ink/20 last:border-b-0">
      <Link
        to={m.href}
        className="flex min-h-16 items-center justify-between gap-3 px-3 py-2.5 active:bg-pressed"
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{m.title}</span>
          <span className="truncate text-sm text-muted">{m.counterpart}</span>
          <span className="tabular text-sm text-muted">
            {m.invoiceRef} · {formatDate(m.at)}
          </span>
        </span>
        <span className={`flex shrink-0 flex-col items-end ${flow.tone}`}>
          <span className="sr-only">
            {flow.spoken}
            {spokenMoney(m.amount)}
          </span>
          <span aria-hidden="true" className={`tabular font-semibold ${flow.tone}`}>
            {flow.sign}
            {formatMoney(m.amount)}
          </span>
          <span aria-hidden="true" className="text-xs">
            {' '}
            USDC
          </span>
        </span>
      </Link>
    </li>
  );
}

export function RecentMovements({ movements }: { movements: Movement[] }) {
  return (
    <section aria-labelledby="movimientos" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="movimientos" className="text-lg font-bold">
          Últimos movimientos
        </h2>
        <Link
          to="/actividad"
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold underline underline-offset-4"
        >
          Ver todo
        </Link>
      </div>
      {movements.length === 0 ? (
        <p className="flex items-center gap-2 rounded-card border-2 border-ink bg-card p-4">
          <IconClock />
          <span>Aún no hay movimientos</span>
        </p>
      ) : (
        <ul className="rounded-card border-2 border-ink bg-card">
          {movements.map((m) => (
            <Row key={m.id} movement={m} />
          ))}
        </ul>
      )}
    </section>
  );
}
