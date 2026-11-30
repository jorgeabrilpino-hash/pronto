# NEXO-STATUS — Pronto

> Memoria corta del proyecto. Una sesión nueva lee **solo este archivo** y abre lo demás únicamente si su tarea lo pide. Máximo una página y media: lo viejo se borra (queda en Git).
> Actualizado: 30 nov 2026.

## 1. Proyecto

- **Qué es:** el comprador ofrece pagar antes una factura aprobada, con descuento visible. Reserva el neto en un contrato Soroban; el proveedor cobra en la misma operación en que acepta, o espera. Si la oferta vence, el comprador puede recuperar la reserva.
- **Para quién:** MYPE proveedoras en Perú y sus clientes. No es factoring.
- **Objetivo ahora:** MVP claro, completo y seguro en **Testnet** para Buildathon Stellar Codember Perú 2026.
- **Fechas:** entrega en Stellar Apex el **4 dic, 11:59 p. m.**; Demo Day el **5 dic, 9:00 a. m.**
- **Jurado:** uso de Stellar 25 %, funcionalidad y calidad 25 %, problema e impacto 20 %, innovación 15 %, experiencia 15 %.

## 2. Dónde está el código

- **Carpeta de trabajo:** `.claude/worktrees/checkpoint`, rama **`checkpoint`**. La carpeta principal del repositorio tiene código viejo.
- **GitHub:** `origin/main` está en `2050de0` (25 nov). Hay más de 25 commits locales **sin subir**.
- Monorepo pnpm: `contracts/pronto_offer` (Rust), `apps/api` (Hono, hexagonal), `apps/web` (React, Vite), `packages/shared` (zod), `supabase/`.
- Contrato USDC de prueba: `CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4`.

## 3. Hecho y verificado (29-30 nov)

- Presentación para deslizar que termina en «Ingresa a Pronto»; demo de un toque.
- Factura con adjunto, confirmación, oferta, cobro y comprobante. En el navegador se vio la demo y un cobro real en Testnet (200,00 → 229,55 USDC).
- «¿Cuánto puedo esperar?» (datos solo en el dispositivo).
- Más de 30 días exige el acuerdo adjunto; Pronto no lo verifica. Migración aplicada.
- Seguridad: vínculo de cuenta con sesión de máximo 5 minutos, rechazo de identidades mezcladas, envío sin montos ambiguos. Un verificador independiente no encontró bloqueos; después se corrigió uno de sus avisos.
- Pruebas: compartidas 11, API 309 (9 omitidas), web 363, esquema 96, Postgres 17.
- Comisiones leídas en Testnet: reservar 0,0514 XLM; cobrar 0,0014 XLM.

## 4. En curso

- **Moneda al leer el XML** (otra sesión, edita esta misma carpeta, **sin commit**): en el último commit, una factura en soles se rellena como USDC. No dar por corregido hasta ver el commit.

## 5. Falta (en orden)

1. Terminar la corrección del XML.
2. **Preguntar al mentor** (sección 6) antes de agregar funciones.
3. Otra billetera: analizar y decidir. Hoy solo está activada Varial; la app solo pide dirección, red y firma de transacciones, así que habría que activar el módulo, agregar un selector, cambiar textos y probar cada operación. Otra dirección es otra cuenta.
4. Probar la web de punta a punta: celular y escritorio, y Varial real.
5. Subir los commits (**solo con permiso de Jorge**) y desplegar web y API (revisar el empaquetado del API en Vercel).
6. Probar registro con correo (Jorge crea la cuenta), envío de USDC y recuperación de una oferta vencida desde la web.
7. Borrar los datos de prueba de Supabase (con permiso).
8. Video, texto de la entrega y envío en Stellar Apex. Congelar funciones antes.
9. Validar en Arequipa; la clave es encontrar un **comprador**.

## 6. Decisiones abiertas

- ¿El track exige **x402**? La guía del evento lo muestra como «tu track» y Pronto no lo usa.
- **Soles:** el contrato recibe el token al desplegarse; la app está fijada en USDC. Koywe lista Perú y Anclap publica un token PEN: ninguno está verificado para Pronto.
- **Pago al vencimiento:** si el proveedor espera, Pronto no registra ese pago.
- **¿Por qué un contrato?** Preparar la comparación con *claimable balances* (sin confirmar en la documentación).

## 7. Límites y riesgos conocidos

- Solo Varial; WalletConnect (celular) sin configurar. Google oculto y sin configurar; ocultarlo es solo de la web, el API sí acepta una identidad solo de Google.
- Pronto no verifica facturas con SUNAT ni acuerdos. La Ley 31362 (art. 7) pide pago por el sistema financiero: USDC probablemente no lo cumple.
- Avisos menores: dos pestañas pueden borrarse el aviso de envío sin confirmar; facturas antiguas de plazo largo sin acuerdo siguen usables.
- No se encontró manejo para restaurar una oferta archivada en la red (almacenamiento extendido unos 45 días); falta confirmar la regla.
- La revisión nativa de los commits del 29-30 nov quedó sin respuesta de Jorge.
- Después de la entrega: rotar la clave secreta de Supabase y borrar copias locales de claves.

## 8. Reglas

- Solo Testnet. Nunca leer ni mostrar secretos ni archivos `.env*`; el archivo de secretos está fuera del repositorio y se carga con `node --env-file`.
- Sin push, despliegue ni publicaciones sin permiso de Jorge. Commits sin atribución de IA.
- **Una sola sesión escribe código a la vez** en esta carpeta.
- Comprobar: `pnpm check` y `pnpm --filter ./apps/web build`. Para la interfaz, recorrido en el navegador. Puertos locales: API 8787, web 5174 (la web recibe solo valores públicos). Hoy los dos servidores están apagados.

## 9. Cómo trabajar

- **Sesión maestra:** lee este archivo, analiza, decide con Jorge y **es la única que lo actualiza**.
- **Sesiones de tarea:** una por tema. Al terminar entregan: qué se hizo, evidencia, commit, pendientes y riesgos. La maestra lo pasa aquí.
- Detalle solo si hace falta: `README.md` (producto y ejecución), `CLAUDE.md` (reglas), `docs/PRONTO_BASE.md` §4 (reglas de negocio), `DESIGN.md` (interfaz). `docs/ROADMAP.md` y `docs/BACKEND_PLAN.md` son planes antiguos.
