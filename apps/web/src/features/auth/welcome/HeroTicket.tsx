import { useEffect, useState } from 'react';
import { ReceiptCard, Stamp } from '@/components/ReceiptCard';
import { formatAmount, parseMoney } from '@/lib/money';
import { useReducedMotion } from './useReducedMotion';

// Worked example of the product docs: 1 000 face, 1,5 % discount, 985 paid today.
const FACE = parseMoney('1000');
const PAID = parseMoney('985');
const STEP = parseMoney('1');
const START_MS = 700;
const TICK_MS = 55;

/** DESIGN.md: money on screen always has two decimals. */
function twoDecimals(value: bigint): string {
  const text = formatAmount(value);
  return text.includes(',') ? text : `${text},00`;
}

/** Counts from the face amount down to what is paid today, then reports it landed. */
function useCountdown(reduced: boolean, play: boolean): { value: bigint; done: boolean } {
  const [value, setValue] = useState(FACE);

  useEffect(() => {
    if (reduced || !play) return;
    let tick: ReturnType<typeof setInterval> | undefined;
    let current = FACE;
    setValue(current);
    const start = setTimeout(() => {
      tick = setInterval(() => {
        current -= STEP;
        setValue(current);
        if (current <= PAID) clearInterval(tick);
      }, TICK_MS);
    }, START_MS);
    return () => {
      clearTimeout(start);
      clearInterval(tick);
    };
  }, [reduced, play]);

  const shown = reduced ? PAID : value;
  return { value: shown, done: shown <= PAID };
}

/** The black ticket: an example invoice being paid today with a clear discount. */
export function HeroTicket({ play = true }: { play?: boolean }) {
  const { value, done } = useCountdown(useReducedMotion(), play);

  return (
    <ReceiptCard
      tone="dark"
      body={
        <>
          <div className="flex min-h-7 items-center justify-between gap-3">
            <span className="label text-paper/70">Ejemplo · factura F001-123</span>
            {done ? (
              <span className="inline-block animate-stamp-land">
                <Stamp tilt>Pagado</Stamp>
              </span>
            ) : null}
          </div>
          <p className="flex items-baseline justify-between gap-3 text-sm text-paper/70">
            <span>Importe de la factura</span>
            <span className={`tabular ${done ? 'line-through' : ''}`}>
              {twoDecimals(FACE)} USDC
            </span>
          </p>
          <p className="text-sm font-semibold">Pago hoy</p>
          <p className="flex items-baseline gap-2">
            <span
              aria-hidden="true"
              data-testid="paid-figure"
              className="tabular text-[40px] font-bold leading-none"
            >
              {twoDecimals(value)}
            </span>
            <span className="sr-only">{twoDecimals(PAID)}</span>
            <span className="text-sm font-semibold">USDC</span>
          </p>
        </>
      }
      stub={
        <p className="tabular text-sm text-paper/80">
          Descuento 1,5 %: quien paga ahorra 15,00 USDC.
        </p>
      }
    />
  );
}
