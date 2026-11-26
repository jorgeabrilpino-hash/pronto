const STEPS = [
  'El proveedor envía la factura y el cliente la confirma.',
  'El cliente ofrece pagar hoy y reserva el neto.',
  'El proveedor acepta y cobra en la misma operación.',
];

/** Short "how it works" teaser; the full walkthrough lives in /como-funciona. */
export function StepsTeaser() {
  return (
    <section className="flex flex-col gap-3">
      <h2 id="steps-teaser" className="label text-muted">
        En 3 pasos
      </h2>
      <ol aria-labelledby="steps-teaser" className="flex flex-col gap-2">
        {STEPS.map((text, i) => (
          <li
            key={text}
            className="rise flex items-center gap-3 rounded-card border-2 border-ink bg-card p-3"
            style={{ animationDelay: `${360 + i * 140}ms` }}
          >
            <span className="tabular flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-card">
              {i + 1}
            </span>
            <span className="text-[15px]">{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
