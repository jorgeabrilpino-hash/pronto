import { useSession } from '@/api/session';
import { LinkButton } from '@/components/Button';
import { Screen } from '@/components/Screen';

const STEPS = [
  {
    title: 'La factura se confirma',
    supplier: 'Envías la factura a tu cliente.',
    buyer: 'La revisas y la confirmas.',
  },
  {
    title: 'Se ofrece pagar hoy',
    supplier: 'Ves el descuento, el neto y hasta cuándo vale la oferta.',
    buyer: 'Eliges el descuento y reservas el neto en la red.',
  },
  {
    title: 'El proveedor decide',
    supplier: 'Si aceptas, cobras en la misma operación. Si no, puedes esperar.',
    buyer: 'Si acepta, tu reserva pasa al proveedor y pagas menos.',
  },
  {
    title: 'Si la oferta vence',
    supplier: 'Ya no puedes aceptarla y no se cobra el neto.',
    buyer: 'Puedes recuperar tu reserva.',
  },
];

function Side({ who, text, tone }: { who: string; text: string; tone: string }) {
  return (
    <p className="flex flex-col items-start gap-1">
      <span className={`label rounded-full border-2 border-ink px-2 py-0.5 ${tone}`}>{who}</span>
      <span className="text-[15px]">{text}</span>
    </p>
  );
}

/** One walkthrough for both sides, with one worked example. */
export function HowItWorks() {
  const session = useSession();

  return (
    <Screen
      title="Cómo funciona"
      footer={session ? undefined : <LinkButton to="/entrar">Entrar</LinkButton>}
    >
      <p className="text-[15px]">
        Tu cliente puede pagar hoy una factura aprobada, con un descuento a la vista. No es
        factoring: no hay inversionistas.
      </p>
      <p className="text-[15px]">
        Antes de decidir, quien vende puede usar «¿Cuánto puedo esperar?» con sus propios datos. Es
        una estimación: no predice si el cliente pagará ni amplía plazos legales.
      </p>

      <ol aria-label="El recorrido" className="flex flex-col">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="rise flex flex-col"
            style={{ animationDelay: `${i * 140}ms` }}
          >
            <div className="flex flex-col gap-3 rounded-card border-2 border-ink bg-card p-4 shadow-hard">
              <h2 className="flex items-center gap-3 font-bold">
                <span className="tabular flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm text-card">
                  {i + 1}
                </span>
                {step.title}
              </h2>
              <Side who="Proveedor" text={step.supplier} tone="bg-card" />
              <Side who="Comprador" text={step.buyer} tone="bg-paper" />
            </div>
            {i < STEPS.length - 1 ? (
              <span aria-hidden="true" className="ml-8 h-5 w-0.5 bg-ink" />
            ) : null}
          </li>
        ))}
      </ol>

      <section className="flex flex-col gap-3 rounded-card border-2 border-ink bg-card p-4">
        <h2 className="font-bold">Ejemplo con 1,5 % de descuento</h2>
        <div
          aria-hidden="true"
          className="flex h-5 overflow-hidden rounded-full border-2 border-ink"
        >
          <span className="grow-x flex-1 bg-green" />
          <span className="w-3 border-l-2 border-ink bg-card" />
        </div>
        <dl className="tabular grid grid-cols-[1fr_auto] gap-y-1 text-[15px]">
          <dt>Factura</dt>
          <dd className="text-right font-semibold">1 000,00 USDC</dd>
          <dt>El proveedor cobra hoy</dt>
          <dd className="text-right font-semibold text-green">985,00 USDC</dd>
          <dt>El comprador ahorra</dt>
          <dd className="text-right font-semibold">15,00 USDC</dd>
        </dl>
        <p className="tabular text-sm text-muted">
          Equivalente anual, solo como referencia, pagando 30 días antes: (15 ÷ 985) × (365 ÷ 30) ≈
          18,5 %.
        </p>
      </section>

      <p className="text-sm text-muted">
        Cada operación en la red paga una comisión en XLM. Esto es un prototipo en Testnet: no se
        usa dinero real.
      </p>
    </Screen>
  );
}
