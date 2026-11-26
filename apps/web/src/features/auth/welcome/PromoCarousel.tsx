import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

const ROTATE_MS = 4_500;

/** Only claims the product really keeps: see docs/PRONTO_BASE.md section 4. */
export const PROMOS = [
  {
    tag: 'Si vendes',
    title: 'Cobra antes de la fecha de pago',
    text: 'Tu cliente ofrece pagarte hoy. Ves el descuento y el neto antes de aceptar.',
    tone: 'bg-green text-card',
  },
  {
    tag: 'En la red',
    title: 'El dinero ya está reservado',
    text: 'La oferta guarda el neto en un contrato de Stellar. Al aceptar, cobras en la misma operación.',
    tone: 'bg-stellar text-ink',
  },
  {
    tag: 'Si compras',
    title: 'Paga antes y paga menos',
    text: 'Tú eliges el descuento. Si la oferta vence sin aceptarse, puedes recuperar tu reserva.',
    tone: 'bg-card text-ink',
  },
  {
    tag: 'Sin inversionistas',
    title: 'Es entre tú y tu cliente',
    text: 'No es factoring: nadie compra tu factura. Paga tu propio cliente.',
    tone: 'bg-ink text-card',
  },
];

/** Distance between two cards; 0 before layout. */
function stride(track: HTMLElement): number {
  const first = track.children[0] as HTMLElement | undefined;
  const second = track.children[1] as HTMLElement | undefined;
  return first && second ? second.offsetLeft - first.offsetLeft : 0;
}

/**
 * Swipeable ad cards that rotate on their own until the visitor touches or pauses them.
 * With reduced motion they are a plain list: nothing moves and nothing is hidden.
 */
export function PromoCarousel() {
  const reduced = useReducedMotion();
  const track = useRef<HTMLUListElement>(null);
  /** True only while the visitor moves the cards; our own scrolling never moves the dots. */
  const byHand = useRef(false);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  /** Shows one card. Scrolls the track only, never the page. */
  const goTo = useCallback((index: number) => {
    byHand.current = false;
    setActive(index);
    const el = track.current;
    el?.scrollTo?.({ left: index * stride(el), behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (reduced || paused) return;
    const timer = setTimeout(() => goTo((active + 1) % PROMOS.length), ROTATE_MS);
    return () => clearTimeout(timer);
  }, [reduced, paused, active, goTo]);

  function takeOver() {
    byHand.current = true;
    setPaused(true);
  }

  /** After a swipe, the dots follow the card on screen. */
  function followSwipe() {
    const el = track.current;
    if (!byHand.current || !el) return;
    const size = stride(el);
    if (!size) return;
    const index = Math.round(el.scrollLeft / size);
    setActive(Math.max(0, Math.min(PROMOS.length - 1, index)));
  }

  return (
    <section aria-label="Por qué Pronto" className="flex flex-col gap-2">
      <ul
        ref={track}
        onPointerDown={reduced ? undefined : takeOver}
        onWheel={reduced ? undefined : takeOver}
        onScroll={reduced ? undefined : followSwipe}
        className={
          reduced
            ? 'flex flex-col gap-3'
            : 'no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 pr-1'
        }
      >
        {PROMOS.map((promo) => (
          <li
            key={promo.title}
            className={`flex flex-col items-start gap-1.5 rounded-card border-2 border-ink p-4 shadow-hard ${promo.tone} ${
              reduced ? '' : 'w-[86%] shrink-0 snap-start'
            }`}
          >
            <span className="label rounded-full border-2 border-current px-2 py-0.5">
              {promo.tag}
            </span>
            <p className="display text-[20px]">{promo.title}</p>
            <p className="text-sm">{promo.text}</p>
          </li>
        ))}
      </ul>
      {reduced ? null : (
        <div className="flex items-center justify-between gap-2">
          <div className="flex">
            {PROMOS.map((promo, i) => (
              <button
                key={promo.title}
                type="button"
                aria-label={`Ver anuncio ${i + 1} de ${PROMOS.length}`}
                aria-current={i === active ? 'true' : undefined}
                onClick={() => {
                  setPaused(true);
                  goTo(i);
                }}
                className="flex size-11 items-center justify-center"
              >
                <span
                  className={`block h-3 rounded-full border-2 border-ink transition-[width] ${
                    i === active ? 'w-7 bg-ink' : 'w-3 bg-card'
                  }`}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={paused ? 'Reanudar anuncios' : 'Pausar anuncios'}
            onClick={() => setPaused((p) => !p)}
            className="min-h-11 rounded-full border-2 border-ink bg-card px-4 text-xs font-bold"
          >
            {paused ? 'Reanudar' : 'Pausar'}
          </button>
        </div>
      )}
    </section>
  );
}
