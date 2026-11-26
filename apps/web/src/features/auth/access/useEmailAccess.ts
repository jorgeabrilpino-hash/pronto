import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { continueWithIdentity } from './continueWithIdentity';

interface Held {
  email: string;
  password: string;
  accessToken: string;
}

/** Shared by register and log in: authenticate, trade the token, move on. */
export function useEmailAccess(
  authenticate: (email: string, password: string) => Promise<string>,
  from: string | null,
) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Memory only, like the form itself. It lets a retry after a failed exchange reuse the
  // token instead of creating the same account twice.
  const held = useRef<Held | null>(null);

  async function run(email: string, password: string) {
    setBusy(true);
    setError(null);
    try {
      const previous = held.current;
      const accessToken =
        previous?.email === email && previous.password === password
          ? previous.accessToken
          : await authenticate(email, password);
      held.current = { email, password, accessToken };
      const to = await continueWithIdentity(accessToken, from);
      held.current = null;
      navigate(to, { replace: true, state: { from } });
    } catch (e) {
      if (isApiError(e, 'IDENTITY_INVALID')) held.current = null;
      setError(e);
      setBusy(false);
    }
  }

  return { busy, error, run };
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
