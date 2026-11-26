import { type FormEvent, useId, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { Field } from '@/components/Field';
import { Screen } from '@/components/Screen';
import { IdentityError } from '@/identity/errors';
import { isIdentityConfigured, signUp } from '@/identity/supabase';
import { nextRoute } from '../signIn';
import { AccessNotice } from './AccessNotice';
import { useReturnPath } from './returnPath';
import { Unavailable } from './Unavailable';
import { isEmail, useEmailAccess } from './useEmailAccess';

const MIN_PASSWORD = 8;

/** Register with email and password. A wallet is still joined on the next screen. */
export function RegisterEmailPage() {
  const from = useReturnPath();
  const session = useSession();
  const navigate = useNavigate();
  const formId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useEmailAccess(signUp, from);

  if (session) return <Navigate to={nextRoute(session, from)} replace />;
  if (!isIdentityConfigured()) return <Unavailable title="Registrarme" from={from} />;

  const emailError = isEmail(email.trim()) ? undefined : 'Escribe un correo válido';
  const passwordError =
    password.length >= MIN_PASSWORD ? undefined : `Usa al menos ${MIN_PASSWORD} caracteres`;
  const repeatError = repeat === password ? undefined : 'Las contraseñas no coinciden';

  function submit() {
    setTouched(true);
    if (busy || emailError || passwordError || repeatError) return;
    void run(email.trim(), password);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  const toLogin =
    error instanceof IdentityError &&
    (error.kind === 'email_taken' || error.kind === 'confirm_email');

  return (
    <Screen
      title="Registrarme"
      back={() => navigate('/entrar', { state: { from } })}
      footer={
        <>
          <Button type="submit" form={formId} loading={busy} loadingLabel="Creando…">
            Crear mi cuenta
          </Button>
          <LinkButton to="/iniciar-sesion" state={{ from }} variant="text">
            Ya tengo cuenta
          </LinkButton>
        </>
      }
    >
      <p className="text-[15px]">Crea tu cuenta con tu correo. Después la unes a tu billetera.</p>
      <form
        id={formId}
        method="post"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        <Field
          label="Correo"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={touched ? emailError : undefined}
        />
        <Field
          label="Contraseña"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={touched ? passwordError : undefined}
          hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
        />
        <Field
          label="Repite la contraseña"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={touched ? repeatError : undefined}
        />
      </form>
      {error ? (
        <AccessNotice
          error={error}
          onAction={toLogin ? () => navigate('/iniciar-sesion', { state: { from } }) : submit}
        />
      ) : null}
    </Screen>
  );
}
