import type { Profile } from '@pronto/shared';

const OPTIONS: Array<{ value: Profile; title: string; text: string }> = [
  {
    value: 'both',
    title: 'Pago y cobro',
    text: 'Pago a mis proveedores y también envío mis facturas para cobrar.',
  },
  { value: 'buyer', title: 'Solo pago', text: 'Recibo facturas, las confirmo y las pago.' },
];

/** Two kinds of account. The app adapts to this choice; it can be changed later in Perfil. */
export function ProfileCards({
  value,
  onChange,
  disabled = false,
  error,
}: {
  value: Profile | null;
  onChange: (v: Profile) => void;
  disabled?: boolean;
  error?: string | undefined;
}) {
  return (
    <fieldset className="flex flex-col gap-3 border-0 p-0" disabled={disabled}>
      <legend className="label mb-2 text-muted">¿Cómo usas Pronto?</legend>
      {value === 'supplier' ? (
        <p className="text-sm text-muted">
          Tu cuenta solo cobra. Elige «Pago y cobro» si también vas a pagar.
        </p>
      ) : null}
      {OPTIONS.map((o) => {
        const on = value === o.value;
        return (
          <label
            key={o.value}
            className={`hard flex min-h-16 cursor-pointer flex-col justify-center rounded-card border-2 border-ink px-4 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal ${
              on ? 'bg-ink text-card' : 'bg-card'
            }`}
          >
            <input
              type="radio"
              name="profile"
              value={o.value}
              checked={on}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            <span className="font-bold">{o.title}</span>
            <span className={`text-sm ${on ? 'text-card/80' : 'text-muted'}`}>{o.text}</span>
          </label>
        );
      })}
      {error ? <p className="text-sm font-medium text-danger">{error}</p> : null}
    </fieldset>
  );
}
