import type { ReactNode } from 'react';
import { LinkButton } from '@/components/Button';
import { HeroTicket } from './HeroTicket';
import { StepsTeaser } from './StepsTeaser';

export interface Slide {
  tag: string;
  title: string;
  /** `active` is true while the screen is the one being shown. */
  body: (active: boolean) => ReactNode;
}

const CARD = 'rounded-card border-2 border-ink bg-card p-4';

function Today() {
  return (
    <ol aria-label="Lo que pasa hoy" className="flex flex-col gap-2">
      <li className={CARD}>
        <strong className="block">Entregas y emites la factura</strong>
        <span className="text-[15px]">Vendiste al crédito: el dinero todavía no llega.</span>
      </li>
      <li className={`${CARD} overflow-hidden`}>
        <strong className="block">La factura espera</strong>
        <span className="text-[15px]">
          Pasan semanas, y a veces el pago llega después de lo acordado.
        </span>
        <span
          aria-hidden="true"
          className="story-wait hatch-light mt-3 block h-4 rounded-full border-2 border-ink"
        />
      </li>
      <li className={`${CARD} shadow-hard`}>
        <strong className="block">El efectivo lo necesitas ahora</strong>
        <span className="text-[15px]">Para planilla, insumos o alquiler.</span>
      </li>
    </ol>
  );
}

function Choice({ title, text }: { title: string; text: string }) {
  return (
    <li className={`${CARD} shadow-hard`}>
      <strong className="block text-lg">{title}</strong>
      <span className="text-[15px]">{text}</span>
    </li>
  );
}

export const SLIDES: Slide[] = [
  {
    tag: 'Lo que pasa hoy',
    title: 'Vendes al crédito y toca esperar',
    body: () => <Today />,
  },
  {
    tag: 'Qué hace Pronto',
    title: 'Tus facturas y socios en un solo lugar',
    body: (active) => (
      <>
        <p>
          Tu cliente puede ofrecerte pagar antes, con un descuento claro. Al ofrecerlo, reserva el
          neto en un contrato de Stellar.
        </p>
        <HeroTicket play={active} />
        <p className="text-sm text-muted">
          No es factoring: no hay inversionistas. Paga tu propio cliente.
        </p>
      </>
    ),
  },
  {
    tag: 'Si vendes',
    title: 'Tú decides: cobrar hoy o esperar',
    body: () => (
      <>
        <ul className="flex flex-col gap-3">
          <Choice
            title="Cobrar hoy"
            text="Aceptas la oferta y cobras el neto en la misma operación."
          />
          <Choice
            title="Esperar"
            text="No cedes descuento, pero Pronto no asegura que tu cliente pague en la fecha."
          />
        </ul>
        <div className="rounded-card border-2 border-ink bg-ink p-4 text-card">
          <p className="display text-[20px]">¿Cuánto puedo esperar?</p>
          <p className="text-[15px]">
            Al ingresar, escribe tu efectivo, tu reserva y tus gastos: verás una estimación de hasta
            qué fecha te alcanza. No predice si tu cliente pagará.
          </p>
        </div>
      </>
    ),
  },
  {
    tag: 'Cómo funciona',
    title: 'Cómo se hace, en Stellar Testnet',
    body: () => (
      <>
        <StepsTeaser />
        <p className="text-sm text-muted">
          Si la oferta vence sin aceptarse, el comprador puede recuperar su reserva. Cada operación
          en la red paga una comisión en XLM.
        </p>
      </>
    ),
  },
  {
    tag: 'Pronto',
    title: 'Empieza con Pronto',
    body: () => (
      <>
        <p className="text-lg font-semibold">
          Buscamos que los pequeños proveedores puedan cobrar en mejores condiciones.
        </p>
        <div className="flex flex-col gap-3">
          <LinkButton to="/entrar" className="min-h-[60px] text-lg!">
            Ingresa a Pronto
          </LinkButton>
          <LinkButton to="/demo" variant="secondary" className="min-h-[52px] w-full">
            Probar la demo
          </LinkButton>
          <LinkButton to="/como-funciona" variant="text">
            Cómo funciona
          </LinkButton>
        </div>
        <p className="text-sm text-muted">
          Prototipo en Testnet con USDC de prueba: no se usa dinero real. Los importes son de
          ejemplo.
        </p>
      </>
    ),
  },
];
