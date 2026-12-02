# Nota de traspaso — ticket 01

- Qué se hizo (1–3 líneas): se creó el monorepo con npm workspaces: 4 piezas en `apps/` (api, realtime, worker, web) y 11 módulos de negocio en `modules/`, cada uno con TypeScript, una prueba de ejemplo y scripts `build`/`lint`/`test`. `build`, `lint` y `test` corren en verde desde la raíz sobre los 15 paquetes.
- Archivos y módulos tocados: raíz (`package.json`, `tsconfig.base.json`, `eslint.config.js`, `.nvmrc`, `.gitignore`), `apps/{api,realtime,worker,web}/`, `modules/{identidad,carta,pedidos,pagos,cocina,impresion,facturacion,crm,delivery,reclamos,analitica}/`. Se inicializó el repositorio git (sin commits todavía).
- Eventos nuevos o cambiados: ninguno (este ticket no toca el núcleo de eventos; eso es el ticket 07).
- Decisiones tomadas y por qué:
  - Gestor de paquetes: npm workspaces (viene con Node, sin dependencia nueva para un monorepo de este tamaño).
  - Pruebas: `node --test` sobre el JS compilado por `tsc`, sin Jest/Vitest — evita una dependencia de test runner para "una prueba de ejemplo por pieza".
  - Lint: ESLint 9 (flat config) + `typescript-eslint` recomendado, sin reglas de límites entre módulos — esas son del ticket 02 a propósito, para no mezclar responsabilidades.
  - No se crearon aún `packages/` compartidos (núcleo de eventos, contratos): no los pedía este ticket; los crea el ticket 07 cuando hagan falta.
  - `packages/*` no está en el `workspaces` del `package.json` raíz todavía, por la misma razón; se agrega cuando exista el primer paquete ahí.
- Pruebas: qué cubren y cómo correrlas: cada paquete tiene `src/index.test.ts` que verifica que expone su nombre — prueba de humo de que el wiring de TypeScript + test runner funciona en cada pieza. Correr `npm install && npm run build && npm run lint && npm run test` desde la raíz.
- Pendiente o riesgos:
  - Esta máquina tiene Node 24.16.0, no la versión 26 LTS fijada en `CLAUDE.md`. El `package.json` raíz declara `engines.node: ^26.0.0` (advertencia, no bloqueante) para respetar la decisión documentada; `npm install` avisa pero no falla. Confirmar Node 26 en la máquina real de desarrollo y en CI.
  - "CI en verde" del ticket queda pendiente a propósito: la pipeline de GitHub Actions es el ticket 04. Por ahora solo hay verificación local.
  - No hay commit todavía — el repositorio está inicializado (`git init`) pero vacío de historia; falta decidir si se commitea ahora o se deja para después del ticket 02 (prueba de arquitectura), ya que ambos son parte de la misma base.
- Siguiente ticket sugerido: 02 — Prueba automática de arquitectura.
