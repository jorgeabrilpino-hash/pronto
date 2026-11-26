import { useLocation } from 'react-router';

const BASE = 'http://pronto.invalid';

/**
 * The page to go back to after signing in. Only a path inside the app is accepted:
 * it starts with a single "/" and cannot be read as another host.
 */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  // Browsers read "\" as "/" and drop tabs and newlines: both can turn a path into "//host".
  if (/[\\\p{Cc}]/u.test(value)) return null;
  const url = new URL(value, BASE);
  // Dot segments can also collapse into "//host".
  return url.origin === BASE && !url.pathname.startsWith('//') ? value : null;
}

/** The destination carried in the router state from screen to screen. */
export function useReturnPath(): string | null {
  const state = useLocation().state as { from?: unknown } | null;
  return safeReturnPath(state?.from);
}
