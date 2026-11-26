import type { PublicCompany } from '@pronto/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/endpoints';

/** Saved clients (built from the invoices already exchanged): no code or QR needed again. */
export function PartnerPicker({ onPick }: { onPick: (company: PublicCompany) => void }) {
  const q = useQuery({
    queryKey: ['contacts', 'supplier'],
    queryFn: () => api.contacts('supplier'),
  });
  if (!q.data || q.data.length === 0) return null;
  return (
    <section aria-labelledby="my-partners" className="flex flex-col gap-2">
      <h3 id="my-partners" className="font-bold">
        Mis socios
      </h3>
      <ul className="flex flex-col gap-2">
        {q.data.map((company) => (
          <li key={company.id}>
            <button
              type="button"
              onClick={() => onPick(company)}
              className="hard flex min-h-16 w-full flex-col justify-center rounded-card border-2 border-ink bg-card px-4 py-2 text-left"
            >
              <span className="font-semibold">{company.legalName}</span>
              <span className="tabular text-sm text-muted">RUC {company.ruc}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
