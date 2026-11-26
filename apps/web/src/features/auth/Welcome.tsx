import { Navigate } from 'react-router';
import { useSession } from '@/api/session';
import { LinkButton } from '@/components/Button';
import { Plain } from '@/components/Screen';
import { nextRoute } from './signIn';
import { HeroTicket } from './welcome/HeroTicket';
import { PromoCarousel } from './welcome/PromoCarousel';
import { StepsTeaser } from './welcome/StepsTeaser';

/** Welcome: logo, one sentence, promotions, Entrar and "Cómo funciona". No role choice. */
export function Welcome() {
  const session = useSession();
  if (session) return <Navigate to={nextRoute(session)} replace />;

  return (
    <Plain
      footer={
        <>
          <LinkButton to="/entrar">Entrar</LinkButton>
          <LinkButton to="/como-funciona" variant="text">
            Cómo funciona
          </LinkButton>
        </>
      }
    >
      <h1 className="display rise text-[30px]">
        Cobra o paga facturas antes de tiempo, con un descuento claro.
      </h1>
      <div className="rise" style={{ animationDelay: '120ms' }}>
        <HeroTicket />
      </div>
      <div className="rise" style={{ animationDelay: '240ms' }}>
        <PromoCarousel />
      </div>
      <StepsTeaser />
      <p className="text-sm text-muted">
        Prototipo en Testnet con USDC de prueba: no se usa dinero real. Los importes son de ejemplo.
      </p>
    </Plain>
  );
}
