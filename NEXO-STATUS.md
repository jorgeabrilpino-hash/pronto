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
- **GitHub:** `origin/main` recibe la rama `checkpoint` (último push: 30 nov). Comparar con `git log origin/main..checkpoint`.
- Monorepo pnpm: `contracts/pronto_offer` (Rust), `apps/api` (Hono, hexagonal), `apps/web` (React, Vite), `packages/shared` (zod), `supabase/`.
- Contrato USDC de prueba: `CCEP3RMDUYCFD3GJPDTMH2OQGX3KTV4NX7VRCXLUIIU2ZZOSKL4M5BE4`.

## 3. Hecho y verificado (29-30 nov)

- Presentación para deslizar que termina en «Ingresa a Pronto»; demo de un toque.
- Factura con adjunto, confirmación, oferta, cobro y comprobante. En el navegador se vio la demo y un cobro real en Testnet (200,00 → 229,55 USDC).
- «¿Cuánto puedo esperar?» (datos solo en el dispositivo).
- Más de 30 días exige el acuerdo adjunto; Pronto no lo verifica. Migración aplicada.
- Seguridad: vínculo de cuenta con sesión de máximo 5 minutos, rechazo de identidades mezcladas, envío sin montos ambiguos. Un verificador independiente no encontró bloqueos; después se corrigió uno de sus avisos.
- XML en otra moneda: el importe solo se rellena si el XML está claramente en USD; si no, queda vacío y la pantalla dice que Pronto no convierte (`ed06b77`, probado con un XML inventado).
- 3 dic: entrada con **seis billeteras** (selector de la librería: Varial, xBull, Albedo, LOBSTR, Rabet, Hana; solo se vio el selector, ninguna firma real fuera de la demo); la sesión se cierra a los 15 min sin uso y si la billetera cambia de cuenta o se desconecta; los saldos se releen al volver a la pestaña; **Google quitado** (la API solo acepta identidades de correo); registro con tres tipos de cuenta (solo pagos, solo facturas, ambas); la demo permite verse como las dos empresas; aviso «Datos simulados» cuando corre con datos inventados. El «$500» que se veía venía del servidor simulado, no de la billetera.
- 3 dic noche, en la red real: el script de punta a punta pasó completo, el cobro desde la pantalla de la demo se confirmó y se recorrieron las pantallas sin errores. Lo único sin probar es la firma real con Varial (entrar, activar USDC, enviar). El plan de entrega, el pitch de 3 minutos y el guion del video están en `odd/ENTREGA_APEX_PITCH_Y_VIDEO.md` (fuera de Git). Reglas de entrega leídas en las bases: cierre el 4 dic 11:59 p. m. (Lima); la app desplegada es «si aplica».
- Pruebas (3 dic): compartidas 11, API 318 (9 omitidas), web 384, compilación en verde. Esquema 96 y Postgres 17 (29 nov).
- Comisiones leídas en Testnet: reservar 0,0514 XLM; cobrar 0,0014 XLM.

## 4. En curso

- Nada escribiendo código.

## 5. Falta (en orden)

1. **Preguntar al mentor** (sección 6) antes de agregar funciones.
2. Probar firmas reales con Varial (y Albedo, que no necesita instalar). Otra dirección sigue siendo otra cuenta. Sin esa prueba no afirmar que las seis funcionan.
3. Probar la web de punta a punta: celular y escritorio, y Varial real.
4. Desplegar web y API (**solo con permiso de Jorge**; revisar el empaquetado del API en Vercel).
5. Probar registro con correo (Jorge crea la cuenta), envío de USDC y recuperación de una oferta vencida desde la web.
6. Borrar los datos de prueba de Supabase (con permiso).
7. Video, texto de la entrega y envío en Stellar Apex. Congelar funciones antes.
8. Validar en Arequipa; la clave es encontrar un **comprador**.

## 6. Decisiones abiertas

- ¿El track exige **x402**? La guía del evento lo muestra como «tu track» y Pronto no lo usa.
- **Soles:** el contrato recibe el token al desplegarse; la app está fijada en USDC. Koywe lista Perú y Anclap publica un token PEN: ninguno está verificado para Pronto.
- **Pago al vencimiento:** si el proveedor espera, Pronto no registra ese pago.
- **¿Por qué un contrato?** Preparar la comparación con *claimable balances* (sin confirmar en la documentación).

## 7. Límites y riesgos conocidos

- WalletConnect (celular) sin configurar. Las seis billeteras del selector solo se verificaron hasta que abre la lista; el CSP de `apps/web/vercel.json` puede necesitar sus sitios. Para ver la web con datos reales en local, la web debe correr en el puerto 5173 (la API solo admite ese origen en desarrollo).
- Con la web local sin las variables de correo, «Registrarme con correo» y «Iniciar sesión» no se muestran.
- Pronto no verifica facturas con SUNAT ni acuerdos. La Ley 31362 (art. 7) pide pago por el sistema financiero: USDC probablemente no lo cumple.
- Avisos menores: dos pestañas pueden borrarse el aviso de envío sin confirmar; facturas antiguas de plazo largo sin acuerdo siguen usables.
- No se encontró manejo para restaurar una oferta archivada en la red (almacenamiento extendido unos 45 días); falta confirmar la regla.
- La revisión nativa de los commits del 29-30 nov quedó sin respuesta de Jorge.
- Después de la entrega: renovar las claves del proyecto.

## 8. Reglas

- Solo Testnet. Nunca leer ni mostrar secretos ni archivos `.env*`; el archivo de secretos está fuera del repositorio y se carga con `node --env-file`.
- Sin push, despliegue ni publicaciones sin permiso de Jorge. Commits sin atribución de IA.
- **Una sola sesión escribe código a la vez** en esta carpeta.
- Comprobar: `pnpm check` y `pnpm --filter ./apps/web build`. Para la interfaz, recorrido en el navegador. Puertos locales: API 8787, web 5174 (la web recibe solo valores públicos). Hoy los dos servidores están apagados.

## 9. Cómo trabajar

- **Sesión maestra:** lee este archivo, analiza, decide con Jorge y **es la única que lo actualiza**.
- **Sesiones de tarea:** una por tema. Al terminar entregan: qué se hizo, evidencia, commit, pendientes y riesgos. La maestra lo pasa aquí.
- Detalle solo si hace falta: `README.md` (producto y ejecución), `CLAUDE.md` (reglas), `docs/PRONTO_BASE.md` §4 (reglas de negocio), `DESIGN.md` (interfaz). `docs/ROADMAP.md` y `docs/BACKEND_PLAN.md` son planes antiguos.
