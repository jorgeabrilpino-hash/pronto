# Pronto — cobro anticipado para pequeños proveedores

> Buildathon Stellar Codember Perú 2026. **Prototipo en Stellar Testnet.** Usa activos de prueba sin valor: no mueve dinero real.

**Enlaces**

- **App desplegada (Testnet):** <https://pronto-web-delta.vercel.app>. Para probar sin billetera usa «Probar la cuenta demo».
- **API:** <https://pronto-api-five.vercel.app/v1/health>
- **Contrato (Testnet, USDC de prueba):** [`CCEP3RMD…5BE4`](https://stellar.expert/explorer/testnet/contract/CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4)

## Problema

Una pequeña imprenta entrega un pedido y su cliente aprueba la factura, pero el pago está programado para después. Mientras tanto, la imprenta tiene que pagar planilla, insumos y alquiler. La Ley 31362 fija en 30 días calendario el plazo de pago de las facturas de las MYPE, con una excepción para acuerdos escritos y formalizados. En la práctica, el proveedor no tiene una forma simple y transparente de aceptar «cobrar antes con un descuento».

Todavía no medimos con empresas qué tan frecuente es el problema. Esa validación está pendiente.

## Solución

El **comprador** ofrece a su proveedor un pago anticipado con **descuento explícito** y reserva el importe neto en un contrato Soroban. El **proveedor** ve la fecha original, el descuento, el neto y su equivalente anual, y decide:

- **Cobrar:** el contrato transfiere el neto en la misma transacción en que el proveedor acepta.
- **Esperar:** no cede descuento. Pronto no asegura que el cliente pague en la fecha.

Si la oferta vence sin aceptarse, el comprador puede recuperar su reserva.

No es factoring: no hay inversionistas ni se promete rendimiento. El adelanto sale de la tesorería del propio comprador.

### Pronto y el factoring

El factoring ya existe en Perú: empresas registradas como Fimaki, Prestamype o Finsmart compran facturas con dinero de terceros. Pronto no las reemplaza ni afirma ser más barato. Es una alternativa distinta: la ofrece **el propio cliente**, con su caja, sobre una factura que él ya confirmó, y el dinero queda reservado antes de que el proveedor decida.

Pronto solo interviene antes del vencimiento. Qué pasa si el cliente no paga queda fuera del alcance de esta entrega (ver «Hoja de ruta»). Que el proveedor decida esperar y cobre después es una decisión de diseño: Pronto no registra ese pago.

### Qué hace Stellar aquí

La reserva y el cobro son verificables por ambas partes. El proveedor no depende de una promesa: el neto ya está reservado cuando decide, y la transferencia y la aceptación ocurren juntas o no ocurren.

## Qué incluye el prototipo

- Presentación inicial para deslizar, que explica el problema y la propuesta.
- **Demo de un toque**, sin pedir datos: crea dos cuentas de prueba, facturas de ejemplo y una oferta en Testnet. Tarda alrededor de un minuto. Desde Perfil se puede ver la demo como la otra empresa, para recorrer los dos lados de una oferta.
- Facturas con documento adjunto, confirmación o rechazo del cliente, oferta, cobro y comprobante.
- Cartera con saldo, depósito (recibir) y envío de USDC de prueba.
- Tres tipos de cuenta al registrarse (solo pagos, solo facturas, o ambas) y la lista «Mis socios».
- **«¿Cuánto puedo esperar?»:** proyección a 120 días con los datos que escribe el proveedor (efectivo, reserva, ingresos y gastos), con un segundo escenario de ingresos 30 % menores. Los datos quedan solo en el dispositivo. No predice si el cliente pagará.
- **Plazos de más de 30 días:** se exige adjuntar el acuerdo escrito y marcar la declaración. Pronto guarda el archivo y lo muestra a ambas partes, pero **no lo verifica ni confirma que cumpla la ley**.

## Seguridad

- Mover dinero siempre requiere la firma de la billetera.
- Se inicia sesión firmando un reto con la billetera; la sesión dura una hora como máximo y se cierra sola tras 15 minutos sin uso o si la billetera cambia de cuenta o se desconecta. El cierre es del lado del navegador: no hay revocación en el servidor.
- Vincular un correo a una billetera exige una sesión firmada en los últimos 5 minutos.
- No hay acceso con Google. La API solo acepta identidades de correo.
- En el envío de USDC se rechazan montos ambiguos como `1,000` y, si no se puede confirmar un envío, el aviso permanece aunque se recargue la página.
- La base de datos tiene RLS activado y sin acceso público; los adjuntos van a un almacenamiento privado.
- El identificador de oferta es aleatorio. Razón social, RUC y documentos no se escriben en la red.
- La clave de la cuenta demo se guarda en el navegador y solo sirve en Testnet.

No se ha hecho una auditoría externa.

## Arquitectura

Monorepo pnpm en TypeScript, más el contrato en Rust.

| Parte | Carpeta | Qué es |
|---|---|---|
| Contrato | `contracts/pronto_offer` | Soroban: `create_offer`, `accept`, `reclaim`, `get_offer`, `token`. Un activo por despliegue. |
| API | `apps/api` | Arquitectura hexagonal con Hono y OpenAPI. Lee el estado de la red antes de actualizar la base. |
| Web | `apps/web` | React y Vite, pensada para el teléfono. Stellar Wallets Kit con selector de billeteras (Varial, xBull, Albedo, LOBSTR, Rabet y Hana) o cuenta demo. La firma real solo se probó con la cuenta demo: falta probarla con cada billetera. |
| Datos | `supabase/` | Postgres, migraciones y pruebas del esquema. |
| Tipos compartidos | `packages/shared` | Tipos y validaciones que usan la API y la web. |

## Cómo ejecutarlo

Requiere Node 24 o superior y pnpm 11.

```bash
pnpm install
pnpm check                      # formato, tipos y pruebas
pnpm --filter ./apps/web dev    # web; sin VITE_API_URL usa datos simulados
pnpm --filter ./apps/api dev    # API; requiere tu propio proyecto de Supabase
```

- **API:** lee `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` y los datos del contrato desde variables de entorno.
- **Web contra la API real:** `VITE_USE_MOCKS=false`, `VITE_API_URL`, `VITE_PRONTO_CONTRACT_ID` y `VITE_USDC_SAC_ID`. Para el registro con correo, `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`; sin ellas, la pantalla de entrada no ofrece el correo. En desarrollo la API solo admite el origen del puerto 5173.
- **Base de datos:** `pnpm db:migrate` aplica las migraciones.

No se publica ningún secreto en el repositorio.

**Despliegue en Vercel** (dos proyectos, raíz `apps/api` y `apps/web`): el API se empaqueta en un solo archivo porque Node ESM no resuelve los imports sin extensión de las fuentes. Antes de cada `vercel deploy` del API, ejecuta `pnpm --filter @pronto/api build:vercel`; genera `apps/api/api/index.mjs`, que no se versiona. En el API, `ALLOWED_ORIGINS` debe llevar el origen del web; en el web, el CSP de `apps/web/vercel.json` debe permitir la dirección del API en `connect-src`.

Contrato:

```bash
cargo test                 # 11 pruebas
stellar contract build     # requiere Stellar CLI y el target wasm32v1-none
stellar contract deploy --wasm <ruta-del-wasm> --source <identidad> --network testnet -- --token <ID_DEL_SAC>
```

### Probarlo con tu propia billetera

1. Instala una billetera Stellar (por ejemplo Varial) y cámbiala a **Testnet**.
2. En la pantalla de entrada toca «Continuar con mi billetera», elige la billetera y aprueba la firma del reto. Firmar no mueve dinero.
3. Registra tu empresa. Una cuenta nueva empieza vacía: sin facturas ni movimientos.
4. Fondos de prueba: XLM con [Friendbot](https://friendbot.stellar.org) (la app lo pide sola al activar USDC) y USDC de prueba con el [faucet de Circle](https://faucet.circle.com) en Stellar Testnet, usando la dirección que muestra «Depositar» en Cartera.
5. Toca «Activar USDC» y aprueba la transacción en tu billetera. Ya puedes recibir, y enviar con «Enviar USDC».

Para ver un ciclo completo sin una segunda billetera, usa la **cuenta demo**: trae dos empresas de prueba y facturas de ejemplo.

## Evidencia en Testnet

| Instancia | Contrato |
|---|---|
| USDC de prueba (la que usa la app) | [`CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4`](https://stellar.expert/explorer/testnet/contract/CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4) |
| XLM de prueba (verificación del contrato) | [`CDJLAF3FBQCMU35CPTAF3ICL5W3XSTMDOOLWKJU3K4GGC5WOWIRBY52S`](https://stellar.expert/explorer/testnet/contract/CDJLAF3FBQCMU35CPTAF3ICL5W3XSTMDOOLWKJU3K4GGC5WOWIRBY52S) |

Verificado en el navegador el 29 de noviembre de 2026, con la API y la base reales:

- La demo se preparó sola: cuentas de prueba, empresas, facturas y una oferta reservada en la red.
- Al cobrar una oferta de 29,55 USDC, el saldo pasó de 200,00 a 229,55 USDC.
- Se envió una factura a más de 30 días con el acuerdo adjunto y quedó marcada como no verificada.

Verificado de nuevo el 3 de diciembre de 2026 (hora de Lima), con la API local y la red real. El script de punta a punta (`apps/api/scripts/e2e-testnet.mjs`) terminó con «ALL STEPS PASSED»: la factura se confirmó, el comprador reservó, el proveedor cobró en la misma transacción y un segundo cobro lo rechazó el contrato. Las fechas del explorador están en UTC, por eso marcan el 4 de diciembre.

| Qué | Transacción |
|---|---|
| Reserva del comprador | [`de2f20bf…bc5d0b12`](https://stellar.expert/explorer/testnet/tx/de2f20bf4722a5e71266f7964d461142ee29c380d56cd7c923b68299bc5d0b12) |
| Cobro del proveedor, en la misma operación | [`0ed7b230…f4beaf9e`](https://stellar.expert/explorer/testnet/tx/0ed7b230d736b86f9b6af9d4ba941aab42d166e7ee53f3e55496c441f4beaf9e) |
| Cobro hecho desde la pantalla de la demo (29,55 USDC) | [`e40f50da…9cdd0277`](https://stellar.expert/explorer/testnet/tx/e40f50da90ef1a2eed19bad8ddead0ddf348d4a81b583b51616027c29cdd0277) |

La recuperación de una oferta vencida está cubierta por las pruebas del contrato, pero no se ejecutó en la red porque exige esperar el vencimiento.

Los activos son de prueba y **no son soles convertibles**.

## Estado

**Fase:** prototipo funcional en Testnet, ejecutado en local.

Pendiente:

- Despliegue público de la web y la API.
- Probar de punta a punta el registro con correo y la billetera Varial real.
- Probar en la red el envío de USDC y, desde la web, la recuperación de una oferta vencida (la regla está cubierta por las pruebas del contrato).
- Instalación como aplicación (PWA).
- Validación con empresas y video de demostración.

## Alcance y límites conocidos

- Carga manual de obligaciones. No hay integración contable ni con SUNAT, ni verificación externa de facturas ni de la propiedad del RUC. Pronto tampoco detecta si la factura ya fue cedida a un factor: pagarle al proveedor en ese caso sería un error.
- No hay conversión a soles, recuperación de cuentas ni evaluación crediticia.
- El artículo 7 de la Ley 31362 señala el pago a través de empresas del sistema financiero, así que un pago en USDC probablemente no lo cumpla. **Pronto no cumple ni garantiza el cumplimiento de la ley**: la usa como contexto del problema.
- Tributario, sin resolver: Pronto trabaja con el total de la factura y no calcula impuestos. Un descuento posterior a la factura normalmente se respalda con una nota de crédito, y las operaciones sujetas a detracción no entregan todo el neto en la billetera del proveedor. Hay que confirmarlo con un contador.
- Pronto no garantiza el pago de la factura: solo reserva el monto de la oferta mientras está abierta.
- Los importes de ejemplo y el descuento de la demo son ilustrativos; en la práctica lo fija el comprador.
- Sin auditoría externa.

## Hoja de ruta (etapa 2, no construida)

Ideas por validar antes de construir, de menor a mayor complejidad:

1. **Reserva total:** el comprador aparta el 100 % de la factura al confirmarla y el contrato la entrega en la fecha de pago. Requiere cambiar el contrato.
2. **Salida cuando el cliente no paga:** pasado el plazo, la factura confirmada se ofrece a varios factores registrados que pujan por ella, con un mínimo fijado por el proveedor y el costo anual visible. La cesión y el registro los haría el factor. Falta validarlo con un factor, un abogado y un contador, y resolver el cobro en soles.
3. **Billeteras con passkey** para el proveedor que no quiere instalar una extensión.

Vender facturas a personas naturales con rendimiento queda fuera: exige una estructura con licencia y no encaja con las reglas de esta buildathon.

## Integrantes

Jorge, participante individual — GitHub: [jorgeabrilpino-hash](https://github.com/jorgeabrilpino-hash).

## Uso de IA y código previo

- **IA:** el contrato, la API, la web, las pruebas y la documentación se desarrollaron con ayuda de Claude (Anthropic) mediante Claude Code. Las exploraciones de diseño usaron Google Stitch. El producto no usa un modelo de IA para decidir ni para mover dinero.
- **Código previo:** este repositorio parte de cero durante la buildathon.
- **Librerías de terceros:** soroban-sdk, Stellar SDK, Stellar Wallets Kit, Hono, zod, jose, Kysely, node-postgres, React, Vite, MSW y Vitest.

## Licencia

MIT
