import type { Funds } from '@/chain/funds';
import { formatMoney, spokenMoney } from './format';

/** USDC big and XLM for fees. Meant to sit on the black balance card. */
export function BalanceAmounts({ funds }: { funds: Funds }) {
  return (
    <span className="flex flex-col gap-1">
      {funds.usdc === null ? (
        <span className="display text-[28px]">Falta activar</span>
      ) : (
        <span className="tabular flex items-baseline gap-2">
          <span className="sr-only">{spokenMoney(funds.usdc)}</span>
          <span aria-hidden="true" className="display break-all text-[40px]">
            {formatMoney(funds.usdc)}
          </span>
          <span aria-hidden="true" className="text-base font-semibold">
            USDC
          </span>
        </span>
      )}
      <span className="tabular text-sm text-card/80">
        <span>{formatMoney(funds.xlm)}</span> XLM para comisiones
      </span>
    </span>
  );
}
