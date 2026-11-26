import type { UserMessage } from '@pronto/shared';

export type IdentityErrorKind =
  | 'email_taken'
  | 'credentials'
  | 'weak_password'
  | 'invalid_email'
  | 'rate_limited'
  | 'network'
  | 'confirm_email'
  | 'signup_disabled'
  | 'unavailable'
  | 'google_off'
  | 'google_failed'
  | 'unknown';

/** The only copy a person sees for email and Google problems: server text is never shown. */
export const IDENTITY_MESSAGES = {
  email_taken: { message: 'Ese correo ya está registrado.', action: 'Iniciar sesión' },
  credentials: { message: 'Correo o contraseña incorrectos.', action: 'Reintentar' },
  weak_password: {
    message: 'Elige una contraseña más segura, de 8 caracteres o más.',
    action: 'Reintentar',
  },
  invalid_email: { message: 'Revisa tu correo: no parece válido.', action: 'Reintentar' },
  rate_limited: {
    message: 'Demasiados intentos. Espera un momento y vuelve a intentar.',
    action: 'Reintentar',
  },
  network: {
    message: 'No pudimos conectar. Revisa tu internet y vuelve a intentar.',
    action: 'Reintentar',
  },
  confirm_email: {
    message: 'Confirma tu cuenta desde tu correo y luego inicia sesión.',
    action: 'Iniciar sesión',
  },
  signup_disabled: {
    message: 'Ahora no se pueden crear cuentas con correo. Entra con tu billetera.',
    action: 'Reintentar',
  },
  unavailable: { message: 'No disponible en esta instalación.', action: 'Volver' },
  google_off: {
    message: 'Google todavía no está activado. Entra con tu billetera o tu correo.',
    action: 'Volver',
  },
  google_failed: {
    message: 'No pudimos completar el acceso con Google.',
    action: 'Volver a Entrar',
  },
  unknown: {
    message: 'No pudimos completar el acceso. Vuelve a intentar.',
    action: 'Reintentar',
  },
} satisfies Record<IdentityErrorKind, UserMessage>;

/** Carries only a kind: no server text, no token and no password can travel in it. */
export class IdentityError extends Error {
  readonly kind: IdentityErrorKind;
  constructor(kind: IdentityErrorKind) {
    super(kind);
    this.name = 'IdentityError';
    this.kind = kind;
  }
}
