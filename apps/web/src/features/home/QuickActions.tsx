import type { Profile } from '@pronto/shared';
import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { IconList, IconPlus, IconQr, IconUsers, IconWallet } from '@/components/icons';

interface Action {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
}

const NEW: Action = { to: '/facturas/nueva', label: 'Nueva factura', icon: IconPlus };
const TO_PAY: Action = { to: '/facturas?tab=pagar', label: 'Por pagar', icon: IconList };
const MY_CODE: Action = { to: '/mi-codigo', label: 'Mi código', icon: IconQr };
const CONTACTS: Action = { to: '/contactos', label: 'Mis socios', icon: IconUsers };
const WALLET: Action = { to: '/cartera', label: 'Cartera', icon: IconWallet };

const ACTIONS: Record<Profile, Action[]> = {
  supplier: [NEW, MY_CODE, WALLET],
  buyer: [TO_PAY, CONTACTS, WALLET],
  // "Mi código" stays in Perfil; partners are what people come back for.
  both: [NEW, TO_PAY, CONTACTS, WALLET],
};

/** Icon buttons like a wallet app. None is orange: that is the bottom bar's job. */
export function QuickActions({ profile }: { profile: Profile }) {
  return (
    <nav aria-label="Acciones">
      <ul className="grid auto-cols-fr grid-flow-col gap-2">
        {ACTIONS[profile].map(({ to, label, icon: Icon }) => (
          <li key={to} className="flex justify-center">
            <Link to={to} className="group flex min-h-11 w-full flex-col items-center gap-2">
              <span className="hard flex size-14 items-center justify-center rounded-card border-2 border-ink bg-card group-active:bg-pressed">
                <Icon size={24} />
              </span>
              <span className="text-center text-xs font-semibold">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
