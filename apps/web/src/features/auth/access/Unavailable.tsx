import { LinkButton } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { IDENTITY_MESSAGES } from '@/identity/errors';

/** Shown when this installation has no email and Google settings. */
export function Unavailable({ title, from }: { title: string; from: string | null }) {
  return (
    <Screen
      title={title}
      back="/entrar"
      footer={
        <LinkButton to="/entrar" state={{ from }}>
          Volver a Entrar
        </LinkButton>
      }
    >
      <p className="rounded-card border-2 border-ink bg-card p-4 text-[15px]">
        {IDENTITY_MESSAGES.unavailable.message} Puedes entrar con tu billetera.
      </p>
    </Screen>
  );
}
