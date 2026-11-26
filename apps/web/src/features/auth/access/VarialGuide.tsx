/** How to get a Varial wallet, for someone who has never had one. Pronto never asks for keys. */
export function VarialGuide() {
  return (
    <details className="rounded-card border-2 border-ink bg-paper px-3 py-2 text-[15px]">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        ¿Cómo creo mi billetera Varial?
      </summary>
      <ol className="flex list-decimal flex-col gap-2 pb-2 pl-5">
        <li>
          En tu computadora, instala la extensión desde{' '}
          <a
            href="https://varialwallet.com"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline underline-offset-4"
          >
            varialwallet.com
          </a>{' '}
          (Chrome, Firefox o Brave).
        </li>
        <li>Ábrela, elige crear una billetera nueva y define una contraseña.</li>
        <li>
          Anota tu frase de recuperación y guárdala fuera de internet. Pronto nunca te la pedirá.
        </li>
        <li>En Varial, cambia la red a Testnet.</li>
        <li>
          Vuelve aquí, toca «Continuar con mi billetera» y aprueba las solicitudes. Luego, en
          Cartera, activa USDC para recibir y enviar.
        </li>
      </ol>
    </details>
  );
}
