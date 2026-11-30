# Pronto — cobro anticipado para pequeños proveedores

> Buildathon Stellar Codember Perú 2026. **Prototipo en Stellar Testnet.** Usa activos de prueba sin valor: no mueve dinero real.

## Problema

Una pequeña imprenta entrega un pedido y su cliente aprueba la factura, pero el pago está programado para después. Mientras tanto, la imprenta tiene que pagar planilla, insumos y alquiler. La Ley 31362 fija en 30 días calendario el plazo de pago de las facturas de las MYPE, con una excepción para acuerdos escritos y formalizados. En la práctica, el proveedor no tiene una forma simple y transparente de aceptar «cobrar antes con un descuento».

Todavía no medimos con empresas qué tan frecuente es el problema. Esa validación está pendiente.

## Solución

El **comprador** ofrece a su proveedor un pago anticipado con **descuento explícito** y reserva el importe neto en un contrato Soroban. El **proveedor** ve la fecha original, el descuento, el neto y su equivalente anual, y decide:

- **Cobrar:** el contrato transfiere el neto en la misma transacción en que el proveedor acepta.
- **Esperar:** no cede descuento. Pronto no asegura que el cliente pague en la fecha.

Si la oferta vence sin aceptarse, el comprador puede recuperar su reserva.

No es factoring: no hay inversionistas ni se promete rendimiento. El adelanto sale de la tesorería del propio comprador.

### Qué hace Stellar aquí

La reserva y el cobro son verificables por ambas partes. El proveedor no depende de una promesa: el neto ya está reservado cuando decide, y la transferencia y la aceptación ocurren juntas o no ocurren.

## Qué incluye el prototipo

- Presentación inicial para deslizar, que explica el problema y la propuesta.
- **Demo de un toque**, sin pedir datos: crea cuentas de prueba, facturas de ejemplo y una oferta en Testnet. Tarda alrededor de un minuto.
- Facturas con documento adjunto, confirmación o rechazo del cliente, oferta, cobro y comprobante.
- Cartera con saldo, depósito (recibir) y envío de USDC de prueba.
- Perfiles «Pago y cobro» y «Solo pago», y la lista «Mis socios».
- **«¿Cuánto puedo esperar?»:** proyección a 120 días con los datos que escribe el proveedor (efectivo, reserva, ingresos y gastos), con un segundo escenario de ingresos 30 % menores. Los datos quedan solo en el dispositivo. No predice si el cliente pagará.
- **Plazos de más de 30 días:** se exige adjuntar el acuerdo escrito y marcar la declaración. Pronto guarda el archivo y lo muestra a ambas partes, pero **no lo verifica ni confirma que cumpla la ley**.

## Seguridad

- Mover dinero siempre requiere la firma de la billetera.
- Se inicia sesión firmando un reto con la billetera; la sesión dura una hora.
- Vincular un correo a una billetera exige una sesión firmada en los últimos 5 minutos.
- Se rechazan las identidades que mezclan correo y Google. El botón de Google está oculto salvo que `VITE_ENABLE_GOOGLE=true`; el proveedor de Google todavía no está configurado.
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
| Web | `apps/web` | React y Vite, pensada para el teléfono. Stellar Wallets Kit (Varial) o cuenta demo. |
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
- **Web contra la API real:** `VITE_USE_MOCKS=false`, `VITE_API_URL`, `VITE_PRONTO_CONTRACT_ID` y `VITE_USDC_SAC_ID`. Para el registro con correo, `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. `VITE_ENABLE_GOOGLE` es opcional y está desactivado por defecto.
- **Base de datos:** `pnpm db:migrate` aplica las migraciones.

No se publica ningún secreto en el repositorio.

Contrato:

```bash
cargo test                 # 11 pruebas
stellar contract build     # requiere Stellar CLI y el target wasm32v1-none
stellar contract deploy --wasm <ruta-del-wasm> --source <identidad> --network testnet -- --token <ID_DEL_SAC>
```

## Evidencia en Testnet

| Instancia | Contrato |
|---|---|
| USDC de prueba (la que usa la app) | [`CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4`](https://stellar.expert/explorer/testnet/contract/CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4) |
| XLM de prueba (verificación del contrato) | [`CDJLAF3FBQCMU35CPTAF3ICL5W3XSTMDOOLWKJU3K4GGC5WOWIRBY52S`](https://stellar.expert/explorer/testnet/contract/CDJLAF3FBQCMU35CPTAF3ICL5W3XSTMDOOLWKJU3K4GGC5WOWIRBY52S) |

Verificado en el navegador el 29 de noviembre de 2026, con la API y la base reales:

- La demo se preparó sola: cuentas de prueba, empresas, facturas y una oferta reservada en la red.
- Al cobrar una oferta de 29,55 USDC, el saldo pasó de 200,00 a 229,55 USDC.
- Se envió una factura a más de 30 días con el acuerdo adjunto y quedó marcada como no verificada.

Los activos son de prueba y **no son soles convertibles**.

## Estado

**Fase:** prototipo funcional en Testnet, ejecutado en local.

Pendiente:

- Despliegue público de la web y la API.
- Probar de punta a punta el registro con correo y la billetera Varial real.
- Probar en la red el envío de USDC y, desde la web, la recuperación de una oferta vencida (la regla está cubierta por las pruebas del contrato).
- Configurar y probar el acceso con Google.
- Instalación como aplicación (PWA).
- Validación con empresas y video de demostración.

## Alcance y límites

- Carga manual de obligaciones. No hay integración contable ni con SUNAT, ni verificación externa de facturas.
- No hay conversión a soles, recuperación de cuentas ni evaluación crediticia.
- El artículo 7 de la Ley 31362 señala el pago a través de empresas del sistema financiero, así que un pago en USDC probablemente no lo cumpla. Antes de operar con dinero real hace falta revisión legal, tributaria, contable y de protección de datos.

## Integrantes

Jorge, participante individual — GitHub: [jorgeabrilpino-hash](https://github.com/jorgeabrilpino-hash).

## Uso de IA y código previo

- **IA:** el contrato, la API, la web, las pruebas y la documentación se desarrollaron con ayuda de Claude (Anthropic) mediante Claude Code. Las exploraciones de diseño usaron Google Stitch. El producto no usa un modelo de IA para decidir ni para mover dinero.
- **Código previo:** este repositorio parte de cero durante la buildathon.
- **Librerías de terceros:** soroban-sdk, Stellar SDK, Stellar Wallets Kit, Hono, zod, jose, Kysely, node-postgres, React, Vite, MSW y Vitest.

## Licencia

MIT
