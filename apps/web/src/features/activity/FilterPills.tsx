interface Option<T extends string> {
  id: T;
  label: string;
}

/** Outlined filter pills: one is always pressed. */
export function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<Option<T>>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`min-h-11 rounded-full border-2 border-ink px-4 text-sm font-semibold ${
            o.id === value ? 'bg-ink text-card' : 'bg-card text-ink active:bg-pressed'
          }`}
        >
          {o.label}
        </button>
      ))}
    </fieldset>
  );
}
