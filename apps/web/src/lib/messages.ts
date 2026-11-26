import { type ErrorCode, MESSAGES_ES, type UserMessage } from '@pronto/shared';

/** Offline / unreachable server: not an API error code, so the copy lives here. */
export const NETWORK_MESSAGE: UserMessage = { message: 'La red no responde', action: 'Reintentar' };

export function messageFor(code: ErrorCode): UserMessage {
  return MESSAGES_ES[code];
}

export const WALLET_MESSAGES = {
  missing: {
    message:
      'No encontramos Varial en este navegador. Instálala en Chrome, Firefox o Brave, o crea tu cuenta de prueba.',
    action: 'Reintentar',
  },
  rejected: { message: 'No autorizaste la solicitud en tu billetera', action: 'Reintentar' },
  network: {
    message: 'Tu billetera no está en Testnet. Cambia de red y vuelve a intentar.',
    action: 'Reintentar',
  },
  failed: {
    message: 'Tu billetera no respondió. Ábrela, desbloquéala y vuelve a intentar.',
    action: 'Reintentar',
  },
} satisfies Record<'missing' | 'rejected' | 'network' | 'failed', UserMessage>;

export const CHAIN_MESSAGES = {
  failed: { message: 'La operación no se completó', action: 'Reintentar' },
  timeout: { message: 'La red tarda más de lo normal', action: 'Revisar' },
} satisfies Record<'failed' | 'timeout', UserMessage>;
