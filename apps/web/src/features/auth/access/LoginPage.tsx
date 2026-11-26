import { type FormEvent, useId, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useSession } from '@/api/session';
import { Button, LinkButton } from '@/components/Button';
import { Field } from '@/components/Field';
import { Screen } from '@/components/Screen';
import { isIdentityConfigured, logIn } from '@/identity/supabase';
import { nextRoute } from '../signIn';
import { AccessNotice } from './AccessNotice';
import { useReturnPath } from './returnPath';
import { Unavailable } from './Unavailable';
import { isEmail, useEmailAccess } from './useEmailAccess';

/** Log in with email and password, then straight into the profile. */
export function LoginPage() {
  const from = useReturnPath();
  const session = useSession();
  const navigate = useNavigate();
  const formId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useEmailAccess(logIn, from);

  if (session) return <Navigate to={nextRoute(session, from)} replace />;
  if (!isIdentityConfigured()) return <Unavailable title="Iniciar sesión" from={from} />;

  const emailError = isEmail(email.trim()) ? undefined : 'Escribe un correo válido';
  const passwordError = password ? undefined : 'Escribe tu contraseña';

  function submit() {
    setTouched(true);
    if (busy || emailError || passwordError) return;
    void run(email.trim(), password);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  return (
    <Screen
      title="Iniciar sesión"
      back={() => navigate('/entrar', { state: { from } })}
      footer={
        <>
          <Button type="submit" form={formId} loading={busy} loadingLabel="Entrando…">
            Iniciar sesión
          </Button>
          <LinkButton to="/registrarme" state={{ from }} variant="text">
            Crear una cuenta
          </LinkButton>
        </>
      }
    >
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={touched ? passwordError : undefined}
        />
      </form>
      {error ? <AccessNotice error={error} onAction={submit} /> : null}
    </Screen>
  );
}
