# Nota de traspaso — ticket 04

- Qué se hizo (1–3 líneas): pipeline de GitHub Actions (`.github/workflows/ci.yml`) que en cada push a `master` y en cada pull request corre `build`, `lint` (incluye el límite entre módulos del ticket 02), `test` (incluye RLS del ticket 03, contra un servicio de Postgres 18 del propio workflow) y `npm audit --audit-level=high`. Confirmé una corrida real en GitHub Actions: éxito (https://github.com/frey27/myrest/actions/runs/46794182555).
- Archivos y módulos tocados: `.github/workflows/ci.yml` (nuevo).
- Eventos nuevos o cambiados: ninguno.
- Decisiones tomadas y por qué:
  - Postgres para `packages/db` en CI: un *service container* nativo del workflow (no el contenedor efímero autogestionado que la prueba levanta en local), con `PGHOST`/`PGPORT` apuntando a él. La prueba ya soporta esto sin cambios: si `PGPORT` viene en el entorno, no intenta gestionar Docker ella misma.
  - `node-version: '26'` en el workflow (la versión real que fija `CLAUDE.md`), aunque esta máquina de desarrollo solo tiene Node 24 instalada — ver el riesgo ya anotado en el ticket 01.
  - No abrí un pull request de prueba para demostrar el caso "falla y bloquea": eso publicaría contenido visible en tu repo de GitHub solo para una demo descartable. En su lugar, rompí deliberadamente una prueba real (`modules/pedidos/src/index.test.ts`) y corrí los mismos comandos que usa el pipeline (`tsc` + `node --test`) en local: falló con código de salida 1, tal como fallaría en GitHub Actions. Repuse el archivo original después; `git status` queda limpio, nada de esto se commiteó.
- Pruebas: qué cubren y cómo correrlas: el pipeline mismo es la "prueba" de este ticket — no hay un archivo de prueba separado. Para repetir la verificación de que un fallo real bloquea: romper a propósito cualquier assert de un `*.test.ts`, correr `npm run test` desde la raíz (debe fallar con código distinto de cero), corregirlo y volver a correr (debe pasar).
- Pendiente o riesgos:
  - **"Ninguna rama se fusiona a principal si alguna verificación obligatoria falla" no está activado todavía.** Hoy el pipeline corre y reporta rojo/verde, pero nada impide hacer merge o push directo a `master` con CI en rojo — eso requiere activar "Require status checks to pass" en Settings → Branches del repo de GitHub, lo cual es una decisión de configuración del repositorio, no de código, y te la dejo a ti.
  - El `pull_request` trigger corre para PRs hacia cualquier rama; el `push` trigger solo corre para `master`. Si empiezas a trabajar con rama por ticket, cada PR ya dispara CI igual.
  - No hay todavía análisis de tipos como paso separado porque `npm run build` (que corre `tsc`) ya falla si hay un error de tipos; no hace falta duplicarlo.
- Siguiente ticket sugerido: 06 — Entorno local de desarrollo (05, infraestructura en GCP, queda `ready-for-human` y la harás tú cuando tengas acceso al proyecto de Google Cloud).
