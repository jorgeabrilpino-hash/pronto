import { Navigate } from 'react-router';
import { useSession } from '@/api/session';
import { nextRoute } from './signIn';
import { Story } from './welcome/Story';

/** Welcome: a story you swipe through, ending in "Ingresa a Pronto". No role choice. */
export function Welcome() {
  const session = useSession();
  if (session) return <Navigate to={nextRoute(session)} replace />;
  return <Story />;
}
