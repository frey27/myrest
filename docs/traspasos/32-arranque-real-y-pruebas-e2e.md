# Traspaso — Ticket 32: Arranque real de apps/api/apps/web y pruebas e2e

## Qué se construyó
Hasta este ticket, `apps/api` y `apps/web` solo se habían probado en memoria (`app.inject()`, `next build`) — nunca se habían arrancado como procesos reales escuchando un puerto. Esto se volvió indispensable para que los tickets 21/29 pudieran tener una pantalla real que de verdad llame a una API real.

- **`apps/api/src/main.ts`** (nuevo): lee `PGHOST`/`PGPORT`/`PGDATABASE`/`PGUSER`/`PGPASSWORD`/`PORT` de entorno (con los valores de desarrollo local como default) y hace `app.listen()`. `"start": "node dist/main.js"` en su `package.json`.
- **CORS** (`@fastify/cors`): sin esto, el navegador bloquea toda petición desde `apps/web` (otro origen/puerto) con un preflight fallido — encontrado al probar la pantalla real en el navegador, no por una prueba automática. `methods`/`allowedHeaders` explícitos (el default de la librería no incluía `PATCH`, otro hallazgo real del mismo probado manual). Prueba de regresión agregada (`servidor.test.ts`: preflight OPTIONS con `PATCH`).
- **`GET /usuarios`**: única ruta, junto con `/salud`, que no exige `x-usuario-id` — es la que la pantalla "quién soy" usa para listar a quién elegir, antes de que exista ninguna sesión. Nueva función `listarUsuariosActivos` en `modules/identidad` (TDD).
- **`GET /productos?buscar=`**: lectura simple, sin `exigirPermiso` (cualquier usuario activo de la sede la necesita para trabajar, a diferencia de las rutas que escriben). Nueva función `listarProductos` en `modules/carta` (TDD).
- **`apps/web/src/lib/sesion.ts` + `src/lib/api.ts`**: sede fija por variable de entorno (`NEXT_PUBLIC_SEDE_ID`, un solo piloto físico), usuario elegido en `localStorage` — mismo criterio de sesión sin firmar ya decidido en los tickets 15/30, nunca un esquema de token propio.
- **`apps/web/src/app/quien-soy/page.tsx`**: pantalla de selección de usuario (sin contraseña), confirmada con el dueño como la solución para no construir login real (Identity Platform) antes de tiempo.
- **`scripts/dev-seed.mjs`** reescrito: antes solo sembraba el patrón RLS genérico del ticket 06 (`smoke.items`); ahora corre las migraciones reales (outbox, idempotency, identidad, carta, pedidos) y siembra la sede piloto real con categoría, 4 productos y 2 usuarios. Idempotente (sede con id fijo; si ya existe, no repite nada).
- **`tests/e2e`** (workspace nuevo): Playwright real, decisión explícita del dueño tras explicarle el costo (navegador real, arranque de servidores reales, pruebas en segundos no milisegundos) frente a probar solo la capa de datos de la pantalla.

## Decisión de arquitectura: por qué `pretest`/`test`/`run-tests.mjs`, no `globalSetup` de Playwright
Primer intento: usar `globalSetup` de Playwright para arrancar el Postgres efímero y dejar las variables de entorno en `process.env` antes de que Playwright levantara sus `webServer`. No funcionó: `apps/api` arrancó con el puerto por defecto (3001) en vez del 3101 que `globalSetup` había fijado — el orden entre `globalSetup` y el arranque de `webServer` no está garantizado, y `process.env` mutado en un hook no llegó al proceso hijo de manera confiable.

Solución: separar el arranque de Postgres en un script aparte (`setup-db.mjs`), que corre como hook `pretest` de npm **antes** de que `playwright test` siquiera cargue su configuración. `setup-db.mjs` escribe un archivo (`.seed.json`) con host/puerto/sede/ids. `playwright.config.ts` lo lee de forma **síncrona** al cargarse (no en un hook async) y arma los `env` de cada `webServer` explícitamente — sin depender de ningún orden interno de Playwright. `run-tests.mjs` envuelve `playwright test` y siempre corre la limpieza después (`teardown-db.mjs`), conservando el código de salida real de las pruebas (un `posttest` de npm no se garantiza que corra si `test` falla).

## Otro hallazgo real: pruebas e2e en paralelo corrompen un estado compartido
Con el paralelismo por defecto de Playwright (2+ workers), una prueba leía el estado que otra todavía no había terminado de escribir (ambas comparten la misma siembra de Postgres, a diferencia del resto del proyecto donde cada archivo de prueba tiene su propia base de datos aislada). Arrancar un contenedor por archivo de prueba sería correcto pero muy caro para pruebas de navegador. Se optó por `workers: 1` en `tests/e2e/playwright.config.ts`, documentado como una decisión explícita de esta suite, no un cambio de filosofía del resto del proyecto.

## Bug real encontrado y corregido: `crearUsuarioActivo` colisionaba al llamarse dos veces en la misma sede
El helper de prueba de `apps/api` creaba un rol llamado `'cajero'` fijo — la primera prueba que necesitó dos usuarios activos en la misma sede (`GET /usuarios`) chocó con la restricción única `(sede_id, nombre)` de `roles`. Corregido dándole un nombre único por llamada.

## CI
Se agregó un paso (`npx playwright install --with-deps chromium`, en `tests/e2e`) antes de `build`/`lint`/`test`. El resto de la suite de Playwright reutiliza el servicio de Postgres que CI ya levanta (vía el mismo atajo de `ensurePostgres`: si `PGPORT` ya está en el entorno, lo usa tal cual en vez de levantar su propio contenedor).

## Hallazgos de seguridad sobre el commit
- **[Medio, corregido] `apps/api` escuchaba en `0.0.0.0`**: alcanzable desde cualquier máquina de la red, no solo localhost. Corregido: por defecto escucha solo en `127.0.0.1` (`HOST` de entorno para ensancharlo explícitamente si algún día hace falta).
- **[Alto, documentado, no corregido] `GET /usuarios` entrega la lista completa de `idUsuario` de la sede sin ninguna autenticación**: y `idUsuario` es justo el valor que, sin firmar, actúa como credencial de sesión en el resto de la API (tickets 15/30). No es un hallazgo nuevo en el fondo — es la misma simplificación ya aceptada por el dueño (sesión sin firmar, piloto en red de confianza) aplicada a una tercera superficie — pero sí es la primera vez que esa simplificación significa "regalar la lista completa de credenciales válidas" en vez de solo "no verificar la que ya tenías". No se corrige inventando una pieza de autenticación propia (PIN/terminal autorizada) que el proyecto ya decidió no construir hasta Identity Platform; queda documentado aquí explícitamente para que quede claro antes de exponer esto a una red que no sea de confianza.

## Pendiente
- `apps/web` no tiene todavía ninguna otra pantalla (eso es ticket 21, hecho en este mismo turno, y 29).
- `dev-seed.mjs` sigue dejando dos usuarios sin PIN asignado (no hace falta para la pantalla "quién soy"; si en algún momento se necesita autorizar PIN en una terminal, falta sembrarlo).
