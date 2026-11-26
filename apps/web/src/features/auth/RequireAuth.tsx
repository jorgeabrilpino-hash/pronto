import { Navigate, useLocation } from 'react-router';
import { useSession } from '@/api/session';
import { AppShell } from '@/features/shell/AppShell';

/**
 * Layout guard: signed in and registered. An anonymous visitor goes to Entrar, which
 * brings them back to the page they asked for (path and query).
 */
export function RequireAuth() {
  const session = useSession();
  const { pathname, search } = useLocation();
  if (!session) return <Navigate to="/entrar" replace state={{ from: `${pathname}${search}` }} />;
  if (!session.company) return <Navigate to="/registro" replace />;
  return <AppShell />;
}
