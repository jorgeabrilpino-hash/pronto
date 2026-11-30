import { type FormEvent, useState } from 'react';
import { useSession } from '@/api/session';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Screen } from '@/components/Screen';
import { formatDate } from '@/lib/format';
import { formatAmount, parseMoney, toMoneyString } from '@/lib/money';
import { isRealDate, localToday, type Projection, scenarios } from './projection';
import {
  clearDraft,
  type DraftMovement,
  EMPTY_DRAFT,
  loadDraft,
  saveDraft,
  storageKey,
  type WaitDraft,
} from './storage';

const MAX_MOVEMENTS = 200;
const BAD_AMOUNT = 'Usa solo números, sin separador de miles y con hasta 2 decimales (1500,50).';

/** "1 500,50" -> scaled bigint. Null when it could be read in more than one way. */
function readAmount(typed: string): bigint | null {
  const m = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(typed.replace(/\s/g, ''));
  return m ? parseMoney(m[2] ? `${m[1]}.${m[2]}` : `${m[1]}`) : null;
}

interface FormState {
  date: string;
  amount: string;
  label: string;
  kind: DraftMovement['kind'];
}

const EMPTY_FORM: FormState = { date: '', amount: '', label: '', kind: 'expense' };

type Errors = Partial<Record<'date' | 'amount' | 'label', string>>;

function check(form: FormState, today: string): { errors: Errors; amount: bigint } {
  const errors: Errors = {};
  if (!isRealDate(form.date)) errors.date = 'Elige una fecha.';
  else if (form.date < today) errors.date = 'La fecha no puede ser anterior a hoy.';
  const amount = readAmount(form.amount);
  if (!form.amount.trim() || amount === 0n) errors.amount = 'Escribe un monto mayor que 0.';
  else if (amount === null) errors.amount = BAD_AMOUNT;
  if (!form.label.trim()) errors.label = 'Escribe una descripción corta.';
  return { errors, amount: amount ?? 0n };
}

function MovementForm({ today, onAdd }: { today: string; onAdd: (m: DraftMovement) => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<Errors>({});

  function set(name: 'date' | 'amount' | 'label', value: string) {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors(({ [name]: _, ...rest }) => rest);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = check(form, today);
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length > 0) return;
    onAdd({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      date: form.date,
      amount: toMoneyString(checked.amount),
      kind: form.kind,
      label: form.label.trim(),
    });
    setForm({ ...EMPTY_FORM, kind: form.kind });
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-card border-2 border-ink bg-card p-4"
    >
      <fieldset className="flex gap-2">
        <legend className="sr-only">Tipo de movimiento</legend>
        {(
          [
            ['income', 'Ingreso'],
            ['expense', 'Gasto'],
          ] as const
        ).map(([kind, name]) => (
          <label
            key={kind}
            className="flex min-h-11 flex-1 items-center justify-center rounded-full border-2 border-ink bg-card text-[15px] font-semibold has-checked:bg-ink has-checked:text-card has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-signal"
          >
            <input
              type="radio"
              name="kind"
              className="sr-only"
              checked={form.kind === kind}
              onChange={() => setForm((f) => ({ ...f, kind }))}
            />
            {name}
          </label>
        ))}
      </fieldset>
      <Field
        label="Fecha"
        type="date"
        min={today}
        value={form.date}
        error={errors.date}
        onChange={(e) => set('date', e.target.value)}
      />
      <Field
        label="Monto"
        inputMode="decimal"
        autoComplete="off"
        mono
        value={form.amount}
        error={errors.amount}
        onChange={(e) => set('amount', e.target.value)}
      />
      <Field
        label="Descripción"
        maxLength={40}
        autoComplete="off"
        placeholder="Planilla, alquiler, cobro…"
        value={form.label}
        error={errors.label}
        onChange={(e) => set('label', e.target.value)}
      />
      <Button type="submit" variant="secondary">
        Agregar movimiento
      </Button>
    </form>
  );
}

function MovementList({
  movements,
  onRemove,
}: {
  movements: DraftMovement[];
  onRemove: (id: string) => void;
}) {
  if (movements.length === 0) {
    return <p className="text-[15px] text-muted">Aún no agregas movimientos.</p>;
  }
  return (
    <ul aria-label="Movimientos esperados" className="rounded-card border-2 border-ink bg-card">
      {[...movements]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((m) => (
          <li
            key={m.id}
            className="flex items-center gap-3 border-b border-ink/20 py-2 pl-3 pr-1 last:border-b-0"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{m.label}</span>
              <span className="tabular text-sm text-muted">
                {formatDate(m.date)} · {m.kind === 'income' ? 'Ingreso' : 'Gasto'}
              </span>
            </span>
            <span className="tabular shrink-0 font-semibold">
              {m.kind === 'income' ? '+' : '−'} {formatAmount(m.amount)}
            </span>
            <button
              type="button"
              aria-label={`Quitar ${m.label}`}
              onClick={() => onRemove(m.id)}
              className="min-h-11 shrink-0 px-2 text-sm font-medium underline underline-offset-4"
            >
              Quitar
            </button>
          </li>
        ))}
    </ul>
  );
}

function Verdict({ result }: { result: Projection }) {
  if (result.status === 'never_drops') {
    return (
      <p className="font-semibold">
        Según los datos que escribiste, tu saldo no baja de tu reserva en los próximos 120 días.
      </p>
    );
  }
  if (result.status === 'already_below') {
    return (
      <p className="tabular font-semibold">
        Según los datos que escribiste, hoy ya estás por debajo de tu reserva: faltan{' '}
        {formatAmount(result.shortfall)}.
      </p>
    );
  }
  return (
    <>
      <p className="font-semibold">
        Según los datos que escribiste, podrías esperar hasta el {formatDate(result.lastSafeDate)}.
      </p>
      <p className="tabular text-[15px]">
        El {formatDate(result.dropDate)} bajaría de tu reserva: faltarían{' '}
        {formatAmount(result.shortfall)}.
      </p>
    </>
  );
}

function ResultCard({
  title,
  label,
  result,
}: {
  title: string;
  label: string;
  result: Projection;
}) {
  return (
    <section
      aria-label={label}
      aria-live="polite"
      className="flex flex-col gap-2 rounded-card border-2 border-ink bg-card p-4 shadow-hard"
    >
      <h2 className="label text-muted">{title}</h2>
      <Verdict result={result} />
    </section>
  );
}

function Results({ draft, today }: { draft: WaitDraft; today: string }) {
  const cash = readAmount(draft.cash);
  const reserve = readAmount(draft.reserve);
  if (cash === null || reserve === null) {
    return (
      <section
        aria-label="Resultado"
        className="rounded-card border-2 border-ink bg-card p-4 text-[15px]"
      >
        Escribe tu efectivo de hoy y tu reserva mínima para ver el resultado.
      </section>
    );
  }
  const { declared, lower } = scenarios({
    today,
    cash,
    reserve,
    movements: draft.movements.map((m) => ({ ...m, amount: parseMoney(m.amount) })),
  });
  return (
    <>
      <ResultCard title="Con tus datos" label="Resultado" result={declared} />
      <ResultCard
        title="Si tus ingresos fueran 30 % menores"
        label="Si tus ingresos fueran 30 % menores"
        result={lower}
      />
    </>
  );
}

function Calculator({ account }: { account: string }) {
  const key = storageKey(account);
  const today = localToday();
  const [draft, setDraft] = useState(() => loadDraft(key));
  const [problem, setProblem] = useState<string | null>(null);
  /** Remounts the form after erasing, so nothing typed survives. */
  const [erased, setErased] = useState(0);

  function update(next: WaitDraft) {
    setDraft(next);
    setProblem(
      saveDraft(key, next)
        ? null
        : 'No se pudo guardar en este dispositivo. Puedes seguir calculando.',
    );
  }

  function erase() {
    setDraft(EMPTY_DRAFT);
    setErased((n) => n + 1);
    setProblem(
      clearDraft(key)
        ? null
        : 'No se pudo borrar lo guardado. Borra los datos del sitio desde tu navegador.',
    );
  }

  const amountError = (typed: string) =>
    typed.trim() && readAmount(typed) === null ? BAD_AMOUNT : undefined;
  const hasPast = draft.movements.some((m) => m.date < today);

  return (
    <Screen title="¿Cuánto puedo esperar?">
      <p className="text-[15px]">
        Estima hasta qué fecha te alcanza el efectivo. Usa la misma moneda en todos los montos.
      </p>
      <Field
        label="Efectivo hoy"
        hint="El dinero que tienes hoy."
        inputMode="decimal"
        autoComplete="off"
        mono
        value={draft.cash}
        error={amountError(draft.cash)}
        onChange={(e) => update({ ...draft, cash: e.target.value })}
      />
      <Field
        label="Reserva mínima"
        hint="Lo que no quieres gastar. Puede ser 0."
        inputMode="decimal"
        autoComplete="off"
        mono
        value={draft.reserve}
        error={amountError(draft.reserve)}
        onChange={(e) => update({ ...draft, reserve: e.target.value })}
      />

      <h2 className="text-lg font-bold">Lo que esperas cobrar y pagar</h2>
      <MovementList
        movements={draft.movements}
        onRemove={(id) =>
          update({ ...draft, movements: draft.movements.filter((m) => m.id !== id) })
        }
      />
      {hasPast ? (
        <p className="text-sm font-medium">
          Los movimientos con fecha pasada no se cuentan. Revisa que tu efectivo de hoy ya los
          incluya.
        </p>
      ) : null}
      {draft.movements.length < MAX_MOVEMENTS ? (
        <MovementForm
          key={erased}
          today={today}
          onAdd={(m) => update({ ...draft, movements: [...draft.movements, m] })}
        />
      ) : null}

      <Results draft={draft} today={today} />

      <p className="text-sm text-muted">
        Es una estimación con los datos que declaraste. No predice si tu cliente pagará y no amplía
        ningún plazo legal de pago. Se miran 120 días; si un ingreso y un gasto caen el mismo día,
        primero se resta el gasto.
      </p>
      <p className="text-sm text-muted">
        Tus datos se guardan solo en este dispositivo y no se envían a ningún servidor.
      </p>
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
      <Button variant="danger" className="self-start" onClick={erase}>
        Borrar mis datos
      </Button>
    </Screen>
  );
}

export function WaitPage() {
  const account = useSession()?.address ?? 'local';
  return <Calculator key={account} account={account} />;
}
