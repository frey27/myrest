# Bitácora de cambios — MyRest

Registro cronológico de qué se construyó y qué errores reales se encontraron (y cómo se corrigieron) en cada ticket. El detalle completo de decisiones y pendientes de cada uno está en `docs/traspasos/NN-slug.md`; esta bitácora es el resumen pensado para que los revisores (`.claude/agents/`, `/review-stage`) sepan rápido dónde mirar y qué ya se probó romper a propósito.

## Etapa 0 — Base

### Ticket 01 — Monorepo y estructura de módulos (2026-12-01)
- Qué se construyó: monorepo con npm workspaces; 4 apps (`api`, `realtime`, `worker`, `web`) y 11 módulos de negocio, cada uno con TypeScript, una prueba de ejemplo y `build`/`lint`/`test` en verde.
- Errores/bugs encontrados: ninguno. Riesgo anotado: esta máquina tiene Node 24, no la versión 26 LTS fijada en `CLAUDE.md` (`engines` queda como advertencia, no bloqueante).

### Ticket 02 — Prueba automática de arquitectura (2026-12-01)
- Qué se construyó: regla de ESLint (`import/no-restricted-paths`, zonas calculadas leyendo `apps/`/`modules/` en disco) que rompe el lint si un paquete importa el `src` de otro; detección de dependencias circulares con un recorrido propio sobre el AST de TypeScript, en `tests/architecture`.
- Errores/bugs encontrados:
  - `eslint.config.js` escaneaba `apps/`/`modules/` con rutas relativas al **cwd del proceso**, no a la ubicación del archivo de configuración — rompía la regla al invocar ESLint desde otro directorio (p. ej. desde una prueba). Corregido anclando todo a `import.meta.url`.
  - **`import/no-cycle` (de `eslint-plugin-import`) nunca detectó nada**, en silencio, con la convención de imports del proyecto (`.js` en el specifier apuntando a un archivo `.ts`, estilo NodeNext). Se reemplazó por una función propia de ~20 líneas sobre el compilador de TypeScript.
  - `node --test <directorio>` falló de forma intermitente con `MODULE_NOT_FOUND` en esta máquina (Windows + Git Bash + Node 24.16.0) al pasarle un directorio explícito; nunca se encontró la causa raíz exacta. Se evadió apuntando al archivo compilado exacto (`node --test dist/boundaries.test.js`).

### Ticket 03 — Base de datos, migraciones y aislamiento por sede (2026-12-01)
- Qué se construyó: `packages/db` (núcleo compartido): pool de Postgres, `withSede()` (contexto de sede por transacción vía `set_config(..., is_local=true)`, equivalente seguro de `SET LOCAL`) y un runner de migraciones por módulo. Roles separados (`myrest_app` sin `BYPASSRLS`, `myrest_migrator` con `BYPASSRLS`), probados contra Postgres 18 real en un contenedor efímero que la propia prueba levanta y apaga.
- Errores/bugs encontrados:
  - Postgres 15+ ya no da `CREATE` en el esquema `public` a `PUBLIC` por defecto — el runner de migraciones no podía crear su tabla `_migrations` hasta agregar el `GRANT` explícito.
  - **`current_setting('app.sede_id', true)` devuelve cadena vacía (`''`), no `NULL`, una vez que esa variable personalizada se usó alguna vez en la conexión** — castear `''` a `uuid` lanzaba error en vez de simplemente no igualar ninguna fila. Corregido con `NULLIF(current_setting(...), '')::uuid` en la política RLS. Este fue el bug más sutil de la etapa: sin la prueba específica de "sin sede_id fijado", habría pasado desapercibido.

### Ticket 04 — Integración continua (2026-12-01)
- Qué se construyó: pipeline de GitHub Actions (`build`, `lint`, `test` con servicio de Postgres, `npm audit --audit-level=high`). Corrida real confirmada en verde.
- Errores/bugs encontrados: ninguno. Decisión registrada: no se abrió un PR de prueba para demostrar el bloqueo por fallo (publicaría contenido descartable en el repo); se verificó localmente rompiendo una prueba real a propósito.

### Ticket 06 — Entorno local de desarrollo (2026-12-02)
- Qué se construyó: `docker-compose.yml` (Postgres 18 + emulador de Pub/Sub) y `npm run dev:up`/`dev:down` como comando único.
- Errores/bugs encontrados:
  - **La imagen `postgres:18-alpine` cambió su convención de volumen**: espera el mount en `/var/lib/postgresql`, no en `/var/lib/postgresql/data` como las imágenes anteriores — el contenedor no arrancaba con el mount viejo.
  - **`packages/db/sql/bootstrap.sql` tenía el nombre de la base escrito a mano** (`GRANT CREATE ON DATABASE myrest_test`, puesto en el ticket 03). Al reusarlo contra `myrest_dev` (este ticket) falló con "database myrest_test does not exist". Corregido con `current_database()` dentro de un `DO $$ ... EXECUTE format(...) $$`, independiente del nombre de la base.

### Ticket 07 — Sobre común de eventos y esquemas tipados (2026-12-02)
- Qué se construyó: `packages/events`: `envelopeBase` (zod) con los 7 campos del sobre, y `defineEvent()` para declarar cada tipo de evento con su propio esquema de `contenido` y un ejemplo que se valida al declararse. Doble prueba: de tipos (`@ts-expect-error`) y en runtime (zod).
- Errores/bugs encontrados:
  - **zod 3.x (la versión que se instaló primero) tiene una vulnerabilidad alta real** (agotamiento de memoria, GHSA-mrhx-c7xc-m3w5) — la detectó `npm audit` de inmediato tras instalar. Se subió a zod 4.6.7+ (parchada) antes de escribir ninguna lógica.
  - **zod v4 valida UUID de forma más estricta que v3** (exige los bits de versión/variante reales del RFC). Los UUID de prueba tipo `1111...1111` que funcionaban conceptualmente ya no pasaban la validación; se corrigieron a UUIDs con nibbles válidos (`1111...4111-8111...`).
  - Un `@ts-expect-error` quedó en la línea equivocada respecto a dónde TypeScript realmente reporta el error en una llamada con inferencia de tipos genérica — daba "directiva sin usar" y el error real sin capturar, a la vez. Se resolvió evitando la inferencia genérica ahí: una anotación de tipo directa en vez de pasar el objeto inline a la función genérica.

### Ticket 08 — Salida confiable (outbox) y publicación (2026-12-02)
- Qué se construyó: `packages/outbox`: `appendToOutbox()` (dentro de la misma transacción del cambio de negocio) y `publishPending()` (publica a Pub/Sub real y marca `publicado_en` solo tras confirmar, por evento, en su propia transacción). Rol nuevo `myrest_worker` sin `BYPASSRLS`, con una política RLS explícita solo sobre `outbox_eventos`. Probado contra Postgres 18 y el emulador de Pub/Sub, ambos reales y autogestionados por la prueba.
- Errores/bugs encontrados:
  - Bug de aislamiento entre pruebas (no de producción): `publishPending` publica todo lo pendiente, así que un evento sin publicar de una prueba anterior se cuela en el tópico de la siguiente. La prueba esperaba "el primer mensaje que llega" y a veces recibía el de otra prueba; se corrigió esperando el id exacto y confirmando (`ack`) lo demás de paso.
  - `@google-cloud/pubsub` v4 arrastraba una cadena de dependencias con 6 vulnerabilidades moderadas (`uuid` con bounds check faltante); se subió a v6, que las resuelve, y de paso cambió la API (`Subscription.pull()`/`.ack()` ya no existen) — se adaptó a la API de eventos (`subscription.on('message', ...)`).
  - Para que `@myrest/outbox` tipara contra `@myrest/db` entre paquetes hubo que activar `declaration: true` en `tsconfig.base.json` (estaba en `false` desde el ticket 01, sin que hiciera falta hasta que un paquete necesitó los tipos de otro).

### Ticket 09 — Receptor idempotente (2026-12-02)
- Qué se construyó: `packages/idempotency`: tabla `eventos_procesados` (clave `consumidor` + `id_evento`) y `consumeOnce()`, el ayudante compartido que todo receptor usa para no duplicar efectos. Mismo patrón de atomicidad que el outbox: el registro de "procesado" y el efecto de negocio van en la transacción de quien llama.
- Errores/bugs encontrados: ninguno — las 3 pruebas pasaron a la primera, sin ningún ajuste. Es el primer ticket de la etapa sin un bug real que corregir.

### Ticket 10 — Orden por entidad, reintentos y cola de errores (2026-12-02)
- Qué se construyó: `packages/consumer`: orden por `id_entidad` (ordenando por `ocurrido_en`, entidades en paralelo entre sí), reintentos con backoff exponencial, y `cola_errores` al agotarlos.
- Errores/bugs encontrados:
  - **Decisión importante, no bug**: probé si el emulador de Pub/Sub soporta `enableMessageOrdering`, `retryPolicy` y `deadLetterPolicy` nativos antes de construir nada propio — los acepta sin error pero los ignora en silencio (`getMetadata()` los devuelve vacíos). Por eso esta capa se construyó en código propio, verificable, en vez de depender de una función de la plataforma que no se puede comprobar localmente.
  - Limitación real de TypeScript: una variable `let` reasignada dentro de un closure async no se angosta (narrow) en el ámbito exterior después de un `await`, incluso con el tipo anotado correctamente — da "Property does not exist on type 'never'" al intentar leerla. Se evitó usando un arreglo con `push` en vez de reasignar.
  - **CI se rompió por primera vez en esta etapa** (commit del ticket 10): `npm run build` corría `--workspaces`, que compila en orden alfabético, no por dependencia. En un clon limpio, `consumer` se compiló antes que `db` y faltaron sus tipos; en esta máquina no se notó porque el `dist/` de tickets anteriores ya estaba en disco. Corregido con *project references* de TypeScript (`tsc -b`, `composite: true`, un `tsconfig.json` raíz que referencia los 21 paquetes en orden de dependencia) y verificado borrando todo `dist/` antes de reconstruir. Lección: verificar siempre desde una build limpia, no confiar en que el `dist/` de una sesión anterior siga ahí.

### Ticket 11 — Registro de eventos (bitácora inmutable) (2026-12-02)
- Qué se construyó: consultas por entidad, sede y fecha sobre `outbox_eventos` (la misma tabla del ticket 08, reusada como bitácora sin duplicar escrituras). Prueba dedicada de que `UPDATE`/`DELETE` del rol de aplicación fallan.
- Errores/bugs encontrados: ninguno — reusa infraestructura ya construida y probada en el ticket 08.

### Ticket 12 — Pruebas de contrato base y filtro de datos personales (2026-12-21)
- Qué se construyó: `assertSinDatosPersonales()` en `packages/events` (filtro recursivo por nombre de campo exacto + forma del valor — correo, DNI — sin importar el nombre) y `generarPruebasDeContrato(evento)`, la plantilla reutilizable que cualquier módulo nuevo llama con su `defineEvent()` para obtener 3 pruebas reales de contrato sin escribirlas desde cero.
- Errores/bugs encontrados:
  - **`ejemplo` de un evento declarado no trae `tipo`/`version`** (los agrega `defineEvent` recién al validar) — la plantilla intentaba validar el ejemplo "pelado" y fallaba con todo evento real. Corregido agregando `tipo`/`version` antes de validar, como ya hacía `defineEvent` internamente.
  - **Hallados por la revisión de seguridad automática tras el push** (no por las pruebas, que no cubrían estos casos): (1) un string suelto dentro de un arreglo (p. ej. `{ contactos: ['ana@example.com'] }`) se devolvía sin revisar — el chequeo de forma del valor solo corría dentro del `for` de un objeto, nunca al recursar sobre un string "pelado". Corregido revisando el valor al principio de la función, antes del `return` por tipo. (2) la lista de campos prohibidos no cubría `pin` (sensible por el PIN de encargado del ticket 17) ni variantes con acentos (`dirección` no normalizaba a `direccion`). Corregido agregando `pin`/`pinusuario`/`pinhash`/`telefonocliente`/`direccionentrega` y despojando acentos en `normalizar()`. 4 pruebas nuevas cubren ambos casos.

### Ticket 13 — Alta de sede y dueño con acceso seguro (2026-12-22)
- Qué se construyó: primer módulo de negocio real, `@myrest/identidad`. Puerto `ProveedorIdentidad` (inicio de sesión) con doble de pruebas que simula `activo`/`mfa_pendiente`/`token_vencido`/`usuario_deshabilitado`; `altaDeSedeYDueno()` crea sede + usuario dueño + evento `local.creado` en una sola transacción, o nada si el 2FA no está activo. Tablas `sedes`/`usuarios` con RLS.
- Errores/bugs encontrados: ninguno — las 7 pruebas (incluida la de llave foránea `usuarios.sede_id → sedes.id` con `FORCE ROW LEVEL SECURITY` en ambas tablas) pasaron a la primera.
- Decisión importante, no bug: el adaptador real de Identity Platform no se construyó — el puerto queda con su doble únicamente, igual que Nubefact/impresión, hasta que exista un proyecto real de GCP (ticket 05).

### Ticket 14 — Roles y permisos editables (2026-12-22)
- Qué se construyó: tabla `roles` (sede, nombre, permisos) y `usuarios.id_rol`; `crearRol()`/`actualizarPermisosDeRol()` publican `rol.actualizado`; `verificarPermiso()` — la verificación de servidor que cualquier módulo futuro llama antes de una acción protegida — consulta el rol vigente en cada llamada, nunca cacheado.
- Errores/bugs encontrados:
  - **Falso positivo real del filtro de PII (ticket 12)**: el denylist tenía `nombre` a secas, pero el catálogo de eventos lo usa legítimamente para roles/productos/etc. (`rol.actualizado.nombre`). La prueba de contrato de este evento fallaba con un evento válido. Corregido quitando `nombre` a secas del denylist (quedan las variantes calificadas: `nombrecompleto`, `nombrecliente`, `nombrereal`) y ajustando la prueba del ticket 12 para usar `nombre_cliente`, más fiel a lo que el criterio realmente pide detectar.
  - **CI falló tras el push por una condición de carrera real**: `bootstrap.sql` (`CREATE ROLE ... IF NOT EXISTS`) y `runMigrations()` (`CREATE TABLE IF NOT EXISTS`) no son atómicos entre sesiones concurrentes; este ticket fue el primero en tener dos archivos de prueba del mismo paquete tocando la base a la vez, lo que expuso la carrera contra el Postgres compartido de CI (en local nunca choca porque cada archivo levanta su propio contenedor). Corregido: cada `CREATE ROLE` atrapa `duplicate_object` y `unique_violation`; `runMigrations()` serializa con `pg_advisory_lock`. Verificado con 5 corridas limpias seguidas contra un Postgres compartido real.
  - **4 hallazgos de la revisión de seguridad automática**: (1) el rol y su evento `rol.actualizado` se escribían en transacciones separadas — corregido, ahora en una sola, igual que `altaSede.ts`; (2) `usuarios.id_rol → roles(id)` sin sede dejaba colar un rol de otra sede (la FK no es sensible a RLS) — corregido con FK compuesta `(sede_id, id_rol) → roles(sede_id, id)`; (3) `GRANT UPDATE` sobre toda la tabla `usuarios` — acotado a la columna `id_rol`; (4) ninguna de las tres funciones de gestión de roles verifica que quien las llama tenga permiso para hacerlo — **no corregido**, documentado como pendiente explícito en el traspaso (no hay todavía ningún llamador real ni esquema de bootstrap que probar).

### Ticket 15 — Pieza de Tiempo real (2026-12-22)
- Qué se construyó: `@myrest/realtime`, primera pieza desplegable real (una de las 3 de Cloud Run). Servidor WebSocket (`ws`) que valida cada conexión contra `perteneceASede()` de Identidad antes de unirla a la sala de su sede; `enrutarEventosASalas()` conecta Pub/Sub a esa difusión por `id_local`. Se amplió la regla de límites del ticket 02: antes bloqueaba cualquier cruce apps↔módulos; ahora las apps sí pueden importar módulos (las apps ensamblan módulos, nunca al revés), los módulos siguen sin poder importarse entre sí.
- Errores/bugs encontrados:
  - **`servidor.cerrar()` colgaba si quedaba alguna conexión abierta**: `WebSocketServer.close()` de `ws` espera a que todas las conexiones cierren solas antes de emitir `'close'`. Corregido terminando cada conexión activa primero.
  - **Bug más sutil: el proceso de pruebas no terminaba aunque las 5 pruebas ya pasaran** — una `Subscription` de Pub/Sub nunca se cerraba, dejando un stream gRPC abierto que impedía la salida de Node por varios minutos. "Las pruebas marcan ✔" y "el proceso termina" resultaron ser dos verificaciones distintas; corregido cerrando la suscripción explícitamente en el `finally` de la prueba.
  - **3 hallazgos reales de la revisión de seguridad automática tras el push**: un error no atrapado en el handler de mensajes (p. ej. la base de datos caída) tumbaba el proceso completo para todas las sedes, no solo la conexión afectada; ni el socket ni el servidor escuchaban su evento `'error'` (sin listener, Node lo relanza y tumba el proceso); un segundo `"unirse"` en la misma conexión podía dejar el socket en dos salas o unirlo a una sala tras cerrarse. Los tres corregidos (try/catch + validación de forma del mensaje, listeners de `'error'` + `maxPayload`, e ignorar un segundo "unirse"). El cuarto hallazgo (sin autenticación real: `idUsuario` viaja sin firmar) queda documentado como pendiente a propósito — depende del adaptador real de Identity Platform (ticket 05/13), que todavía no existe.
  - **Una segunda revisión de seguridad, sobre ese mismo commit, encontró una carrera real (TOCTOU) en la corrección anterior**: el chequeo de "ya unido" se fijaba recién después del `await` a Identidad, así que dos "unirse" mandados sin esperar entre sí pasaban ambos el chequeo. Corregido reclamando la unión con una bandera síncrona antes del `await`. Confirma que incluso una corrección de seguridad necesita su propia verificación — no basta con que el fix "suene" correcto.

## Pendientes conocidos que los revisores deberían mirar con atención
- La regla de límites de módulo (ticket 02) todavía prohíbe cualquier cruce entre `apps/modules`, sin excepción por "llamadas directas permitidas por contrato" (Pedidos→Carta, etc., ya previstas en la arquitectura). Habrá que abrir excepciones explícitas cuando esos módulos se construyan.
- "CI en verde" en varios tickets (01-03) se verificó solo en local hasta que existió el pipeline (ticket 04); a partir del ticket 04 cada ticket cierra con una corrida real confirmada en GitHub Actions.
- El rol `myrest_worker` (ticket 08) tiene una política RLS permisiva (`USING (true)`) sobre la tabla de outbox — es la única tabla donde ese rol tiene acceso; si se le otorga acceso a una tabla nueva en el futuro, revisar que no hereda ese mismo permiso por accidente.
- Los 8 roles de fábrica (dueño, administrador, encargado, cajero, mozo, cocinero, despachador, motorizado) de la sección 3 de `docs/referencia/03-mvp-modulos-y-reglas.md` no están sembrados todavía (ticket 14 solo construyó el mecanismo); el dueño del ticket 13 sigue sin `id_rol` asignado.
- `crearRol`/`actualizarPermisosDeRol`/`asignarRol` (ticket 14) no verifican que el actor que los llama tenga permiso de gestionar roles. Hay que resolverlo (con un esquema de bootstrap para el primer rol de una sede) antes de que cualquier ticket los conecte a una API real.
- El servicio de Tiempo real (ticket 15) solo tiene una sala por sede; cuando existan Cocina/Pagos/Delivery habrá que agregar salas más finas (estación, caja, despacho) sin cambiar el diseño actual. **Tampoco valida ningún token real de Identity Platform todavía — "la sesión" es hoy `{sedeId, idUsuario}` sin firmar, así que no debe exponerse a una red que no sea de confianza hasta que exista el adaptador real.**
