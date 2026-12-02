# Nota de traspaso — ticket 07

- Qué se hizo (1–3 líneas): nuevo paquete `packages/events` (núcleo compartido): el sobre obligatorio de todo evento (`envelopeBase`, con zod) y `defineEvent()`, el mecanismo para declarar cada tipo de evento con su esquema de `contenido` y un ejemplo que se valida al declararse. Dos capas de prueba: una de tipos (`@ts-expect-error`, falla el build) y una en runtime (zod, 5 pruebas).
- Archivos y módulos tocados: `packages/events/` (paquete nuevo completo: `envelope.ts`, `defineEvent.ts`, `index.ts`, `envelope.test.ts`, `envelope.types-check.ts`).
- Eventos nuevos o cambiados: ninguno de negocio; este ticket es el mecanismo, no un evento real todavía (el catálogo real empieza cuando Identidad publique `local.creado` en el ticket 13).
- Decisiones tomadas y por qué:
  - **zod** para el esquema runtime: es el estándar de facto en TypeScript para esto, ya decidido implícitamente por el stack (TypeScript en todo). Lo instalé primero en 3.x y el propio `npm install` avisó de una vulnerabilidad alta real (agotamiento de memoria, GHSA-mrhx-c7xc-m3w5) — subí a zod 4.6.7+ (parchada) antes de seguir; `npm audit --audit-level=high` quedó en 0.
  - **`defineEvent` valida el ejemplo apenas se declara el evento** (no solo cuando alguien lo usa): si el ejemplo no calza con su propio esquema, el módulo falla al cargarse. Así un ejemplo mal hecho se nota en el primer `tsc`/`import`, no en producción.
  - **Versionado**: cada versión de un evento es una llamada separada a `defineEvent` con su propio `version` y su propio esquema de `contenido` — no hay "migración" automática entre versiones, cada una valida independientemente. Lo prueba el caso `pedido.actualizado` v1/v2 en `envelope.test.ts` (es un ejemplo ilustrativo del mecanismo, no un evento real del catálogo).
  - **"No compila"** se prueba con `@ts-expect-error` en `envelope.types-check.ts`, no con una herramienta de prueba de tipos aparte (`tsd`, etc.): es lo que ya trae TypeScript, y `tsc -p .` (parte de `npm run build`) ya falla si el directive queda "sin usar" (es decir, si el código que debía fallar deja de fallar).
  - `ocurrido_en` usa `z.string().datetime()` de zod, que por defecto exige el sufijo `Z` (sin offset) — eso basta para la regla de "UTC"; lo probé explícitamente con un caso `-05:00` que debe rechazarse.
- Pruebas: qué cubren y cómo correrlas: `envelope.test.ts` (5 casos: falta un campo, offset no UTC, sobre completo válido, ejemplo malo rompe `defineEvent`, dos versiones conviven) y `envelope.types-check.ts` (3 casos de tipos). `npm run test --workspace=@myrest/events`, o desde la raíz.
- Pendiente o riesgos:
  - Todavía no corrí esta rama contra CI real (sí corrí el repo completo en local: build, lint, audit y test en verde en los 18 paquetes). Lo confirmo después de pushear.
  - `packages/events` no se conecta aún a nada (ni al outbox del ticket 08 ni a Pub/Sub del ticket 06): es el tipo y la validación solos. La integración real llega con el ticket 08.
- Siguiente ticket sugerido: 08 — Salida confiable (outbox) y publicación.
