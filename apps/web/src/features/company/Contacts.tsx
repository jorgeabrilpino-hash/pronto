import type { Role } from '@pronto/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/endpoints';
import { useCompany } from '@/api/session';
import { ErrorNotice } from '@/components/ErrorNotice';
import { Screen } from '@/components/Screen';
import { useInvoices } from '@/features/invoices/useInvoices';
import { canSupply, profileOf } from '@/features/shell/centralAction';
import { formatDate } from '@/lib/format';
import { formatUsdc } from '@/lib/money';
import { openByPartner } from './partners';

const TABS: Array<{ role: Role; label: string }> = [
  { role: 'supplier', label: 'Mis clientes' },
  { role: 'buyer', label: 'Mis proveedores' },
];

/** View 12, "Mis socios": builds itself from the invoices exchanged, with what is pending. */
export function Contacts() {
  const supplies = canSupply(profileOf(useCompany()));
  const [chosen, setChosen] = useState<Role>('supplier');
  // An account that only pays has no clients: it sees its suppliers.
  const role: Role = supplies ? chosen : 'buyer';
  const q = useQuery({ queryKey: ['contacts', role], queryFn: () => api.contacts(role) });
  const invoices = useInvoices(role);
  const open = openByPartner(invoices.data ?? [], role);
  const verb = role === 'supplier' ? 'Por cobrar' : 'Por pagar';

  return (
    <Screen title="Mis socios">
      {supplies ? (
        <div role="tablist" aria-label="Mis socios" className="flex gap-2">
          {TABS.map((t) => (
            <button
              key={t.role}
              type="button"
              role="tab"
              aria-selected={t.role === role}
              onClick={() => setChosen(t.role)}
              className={`min-h-11 flex-1 rounded-full border-2 border-ink px-4 text-[15px] font-semibold ${
                t.role === role ? 'bg-ink text-card' : 'bg-card text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      {q.isError ? <ErrorNotice error={q.error} onAction={() => q.refetch()} /> : null}
      {q.data?.length === 0 ? (
        <p className="py-8 text-center text-muted">
          Tus socios aparecen aquí con la primera factura.
        </p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {q.data?.map((c) => {
          const pending = open.get(c.id);
          return (
            <li
              key={c.id}
              className="flex flex-col gap-2 rounded-card border-2 border-ink bg-card p-4"
            >
              <Link to={`/e/${c.code}`} className="flex flex-col">
                <span className="font-semibold">{c.legalName}</span>
                <span className="tabular text-sm text-muted">
                  {c.code} · RUC {c.ruc}
                </span>
              </Link>
              <p className="tabular text-sm">
                {pending
                  ? `${verb}: ${formatUsdc(pending.total)} · ${pending.count} ${
                      pending.count === 1 ? 'factura' : 'facturas'
                    } · próxima ${formatDate(pending.nextDue)}`
                  : invoices.data
                    ? 'Nada pendiente'
                    : 'Cargando pendientes…'}
              </p>
              {role === 'supplier' ? (
                <Link
                  to={`/facturas/nueva?code=${encodeURIComponent(c.code)}`}
                  className="min-h-11 content-center self-start text-[15px] font-semibold underline underline-offset-4"
                >
                  Nueva factura
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
