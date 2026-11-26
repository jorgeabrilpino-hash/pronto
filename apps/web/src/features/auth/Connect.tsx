import { type ReactNode, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconBolt, IconWallet } from '@/components/icons';
import { Screen } from '@/components/Screen';
import { setWalletKind, type WalletKind } from '@/wallet';
import { nextRoute, signIn } from './signIn';

async function hasTestAccount(): Promise<boolean> {
  try {
    const { localWallet } = await import('@/wallet/local');
    return (await localWallet.address()) !== null;
  } catch {
    return false;
  }
}

/** One of the two ways in: what you need, what happens, one button. */
function Choice({
  id,
  title,
  icon,
  need,
  happens,
  note,
  delay,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  need: string;
  happens: string;
  note?: string | undefined;
  delay: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rise flex flex-col gap-3 rounded-card border-2 border-ink bg-card p-4 shadow-hard"
      style={{ animationDelay: `${delay}ms` }}
    >
      <h2 id={id} className="display flex items-center gap-3 text-[20px]">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-card">
          {icon}
        </span>
        {title}
      </h2>
      <dl className="flex flex-col gap-2 text-[15px]">
        <div>
          <dt className="label text-muted">Necesitas</dt>
          <dd>{need}</dd>
        </div>
        <div>
          <dt className="label text-muted">Qué pasa</dt>
          <dd>{happens}</dd>
        </div>
      </dl>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
      {children}
    </section>
  );
}

/** Entrar = connect a wallet: your own one, or a testnet account created here. */
export function Connect() {
  const navigate = useNavigate();
  const session = useSession();
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState<WalletKind | null>(null);
  const [failure, setFailure] = useState<{ kind: WalletKind; error: unknown } | null>(null);

  useEffect(() => {
    void hasTestAccount().then(setLocal);
  }, []);

  if (session) return <Navigate to={nextRoute(session)} replace />;

  async function enter(kind: WalletKind) {
    setBusy(kind);
    setFailure(null);
    setWalletKind(kind);
    try {
      navigate(nextRoute(await signIn()), { replace: true });
    } catch (e) {
      setFailure({ kind, error: e });
      setBusy(null);
    }
  }

  /** Shown inside the card that failed, so it is next to the button that was tapped. */
  const notice = (kind: WalletKind) =>
    failure?.kind === kind ? (
      <ErrorNotice error={failure.error} onAction={() => enter(kind)} />
    ) : null;

  return (
    <Screen title="Entrar" back="/">
      <section className="rise flex flex-col gap-2 rounded-card border-2 border-ink bg-ink p-4 text-paper">
        <h2 className="display text-[22px]">Sí, puedes registrarte.</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
          <li>No hay correo ni contraseña: tu billetera es tu cuenta.</li>
          <li>Firmar solo prueba que es tuya. No mueve dinero.</li>
          <li>Si esa billetera ya tiene empresa, entras directo.</li>
          <li>Si es nueva, registras tu empresa en un paso: RUC, razón social, rubro y perfil.</li>
        </ul>
      </section>

      <Choice
        id="own-wallet"
        title="Ya tengo billetera"
        icon={<IconWallet />}
        need="La extensión Varial (antes Freighter) en el navegador de tu computadora, en la red Testnet."
        happens="Autorizas la conexión y firmas un mensaje de acceso."
        note="¿Estás en el celular? Usa la opción de abajo."
        delay={120}
      >
        <Button
          variant={local ? 'secondary' : 'primary'}
          className="w-full"
          onClick={() => enter('kit')}
          loading={busy === 'kit'}
          loadingLabel="Conectando…"
        >
          Conectar mi billetera
        </Button>
        {notice('kit')}
      </Choice>

      <Choice
        id="no-wallet"
        title="Aún no tengo billetera"
        icon={<IconBolt />}
        need={
          local
            ? 'El PIN de 6 dígitos de la cuenta de prueba que ya está en este navegador.'
            : 'Solo un PIN de 6 dígitos que tú eliges.'
        }
        happens={
          local
            ? 'Entras con esa cuenta de Testnet. Vive solo en este dispositivo y es sin valor real.'
            : 'Creamos una cuenta de prueba de Testnet en este navegador, protegida con tu PIN. Vive solo en este dispositivo y es sin valor real.'
        }
        note={local ? undefined : 'Antes de entrar, guardas tu clave de recuperación.'}
        delay={240}
      >
        {local ? (
          <Button
            className="w-full"
            onClick={() => enter('local')}
            loading={busy === 'local'}
            loadingLabel="Entrando…"
          >
            Entrar con mi cuenta de prueba
          </Button>
        ) : (
          <LinkButton to="/cuenta-prueba" variant="secondary" className="w-full">
            Crear mi cuenta de prueba
          </LinkButton>
        )}
        {notice('local')}
      </Choice>
    </Screen>
  );
}
