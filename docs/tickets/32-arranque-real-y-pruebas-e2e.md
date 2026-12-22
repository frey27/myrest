# 32 — Arranque real de apps/api/apps/web y pruebas de extremo a extremo

Etapa: 1 · Infraestructura (no está en `docs/referencia/07-tickets-originales.md`; necesaria para que 21/29 puedan probarse "desde la pantalla" de verdad)

## Qué construir
Hasta ahora `apps/api` y `apps/web` solo existían como armazón probado en memoria (`app.inject()`, `next build`). Ningún `apps/*` se había arrancado nunca como proceso real escuchando un puerto. Este ticket agrega:
- `apps/api/src/main.ts`: arranque real (lee `PGHOST`/`PGPORT`/.../`PORT` de entorno, `app.listen()`).
- CORS en `apps/api` (`@fastify/cors`): sin esto, el navegador bloquea toda petición desde `apps/web` (otro origen).
- `GET /usuarios` (solo exige `x-sede-id`, no `x-usuario-id`): pantalla "quién soy", sin login real todavía.
- `apps/web`: pantalla "quién soy" (elige usuario, sin contraseña, se guarda en `localStorage`), sesión/API client (`src/lib`).
- `scripts/dev-seed.mjs` reescrito: siembra la sede piloto real (categoría, productos, dos usuarios) en vez del patrón RLS genérico del ticket 06.
- `tests/e2e` (nuevo workspace): Playwright real. `setup-db.mjs`/`teardown-db.mjs` (hooks `pretest`/dentro de `test`) arrancan un Postgres efímero propio, siembran datos y los dejan en un archivo que `playwright.config.ts` lee de forma síncrona antes de levantar `apps/api`/`apps/web` como procesos reales.

## Bloqueado por
- 30 (apps/api), 31 (apps/web)

## Estado
hecho

## Criterios de aceptación
- [x] `apps/api` arranca como proceso real y responde en un puerto de verdad
- [x] `apps/web` puede llamar a `apps/api` desde el navegador sin que CORS lo bloquee
- [x] La pantalla "quién soy" lista usuarios reales de la sede y guarda la elección
- [x] `npm run dev:up` deja la sede piloto con carta y usuarios reales, de forma idempotente
- [x] Pruebas Playwright reales (navegador, no solo HTTP) que arrancan su propio Postgres efímero y sus propios `apps/api`/`apps/web`
- [x] CI instala el navegador y corre las pruebas e2e
- [x] CI en verde
- [x] Nota de traspaso escrita
