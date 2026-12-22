# Traspaso — Ticket 30: Armazón de apps/api

## Qué se construyó
`crearServidorApi(pool)` en `apps/api/src/servidor.ts` (Fastify): primer servidor HTTP real del proyecto, conectando pantallas futuras con los módulos de negocio que ya existen.

- **Sesión sin firmar**, mismo criterio ya decidido y documentado en el ticket 15 para Tiempo real (confirmado explícitamente por el dueño antes de implementar, para no repetir la inconsistencia que hubiera significado construir un esquema de token propio): cada petición manda `x-sede-id`/`x-usuario-id` por cabecera, tal cual, sin firma ni token. Un `preHandler` global normaliza y valida que tengan forma de UUID canónico (mismo criterio de `apps/realtime/src/servidor.ts`) y verifica con `perteneceASede` (Identidad, ya construido) que ese `idUsuario` de verdad pertenece a esa sede — mismo chequeo que ya hace Tiempo real antes de unir una conexión a su sala. `GET /salud` es la única ruta que no exige esto.
- **Rutas**, cada una envolviendo una función de módulo ya existente, nunca lógica nueva:
  - `PATCH /productos/:id` → `actualizarProducto` (Carta)
  - `POST /productos/:id/agotado` → `marcarAgotado` (Carta)
  - `POST /productos/:id/reponer` → `reponerProducto` (Carta)
  - `POST /pedidos` → `crearPedido` (Pedidos)
  - `POST /pedidos/:id/items` → `agregarItem` (Pedidos)
  - `POST /pedidos/:id/confirmar` → `confirmarPedido` (Pedidos)
- Un error de dominio conocido (`ProductoInvalidoError`, `PedidoInvalidoError` → 400; `ProductoAgotadoError` → 409) se traduce a un código HTTP razonable con `{ error: mensaje }`; cualquier otro error se deja pasar (Fastify lo convierte en 500, correcto para algo inesperado).

## Bug real encontrado y corregido antes de poder compilar
`modules/carta/package.json` y `modules/pedidos/package.json` no tenían el campo `"main"` (identidad sí lo tiene desde que se creó). Nunca hizo falta porque, hasta este ticket, ningún otro paquete había importado Carta ni Pedidos desde fuera de su propio workspace — es el primer consumidor externo real de ambos módulos. Sin ese campo, la resolución de módulos `NodeNext` de TypeScript no encontraba `@myrest/carta`/`@myrest/pedidos` al compilar `apps/api`. Corregido agregando `"main": "./dist/index.js"` a los dos, igual que ya tenía Identidad.

## Decisiones de alcance, no inventado
- No se construyó "listar/buscar productos" — no existe esa función en Carta todavía (solo `obtenerProducto` por id, `listarCategorias`). Es lógica de negocio nueva, no armazón de API; le toca al ticket 21, que la necesita para su pantalla.
- Las pruebas usan `app.inject()` de Fastify (sin abrir un puerto real) contra un Postgres efímero real, mismo nivel de realismo que el resto del proyecto.
- No hay expiración de sesión, HTTPS, ni 2FA del dueño conectados aquí — documentado como pendiente explícito antes de producción (ver bitácora).

## Hallazgos de seguridad sobre el commit
La revisión automática encontró 5 hallazgos; 4 corregidos:

- **[Crítico ×3, corregido] Mass assignment / escritura entre sedes / suplantación**: las tres rutas que escriben (`PATCH /productos/:id`, `POST /pedidos`, `POST /pedidos/:id/items`) armaban el objeto para el módulo con `{ sedeId: request.sedeId, ..., ...request.body }` — el *spread* del cuerpo iba **después**, así que un cliente podía mandar `sedeId`, `idUsuario` o `pedidoId` en el cuerpo y pisar los valores ya verificados de la sesión, redirigiendo la escritura a otra sede o atribuyendo el pedido a otro usuario. Corregido: cada ruta extrae explícitamente solo los campos que acepta del cuerpo (`nombre`, `precio`, `idCategoria`, `afectaIgv`; `canal`, `claveIdempotencia`, `mesa`, `idCliente`, `direccion`, `zona`, `telefono`; `idProducto`, `cantidad`, `nota`) y pasa `sedeId`/`idUsuario`/`pedidoId` solo desde la sesión y los parámetros de la URL — nunca desde el cuerpo. Dos pruebas nuevas confirman que ni `sedeId`/`idUsuario` en `/pedidos` ni `pedidoId` en `/pedidos/:id/items` logran nada.
- **[Alto, corregido] Sin verificación de permiso (rol)**: a diferencia del resto del proyecto, aquí sí existe la infraestructura real y probada para esto (`verificarPermiso`/`SinPermisoError`, ticket 14) — no usarla en la primera superficie HTTP real habría sido un hueco evitable, no "falta de infraestructura" como en los demás tickets. Corregido: cada ruta protegida llama `verificarPermiso` antes de ejecutar la acción (`'editar_carta'` para las rutas de Carta, `'tomar_pedido'` para las de Pedidos — nombres libres, configurables por sede como cualquier permiso de rol; el dueño puede llamarlos distinto). `SinPermisoError` se traduce a 403.
- **[Alto/Medio, documentado, no corregido] Bypass de autenticación (identidad del cliente sin firmar)**: exactamente la decisión que el dueño confirmó explícitamente antes de implementar este ticket (ver más arriba) — no es un hallazgo nuevo, es la salvedad ya conocida y aceptada del ticket 15, ahora también en `apps/api`. Una segunda pasada de la revisión señaló la misma raíz desde otro ángulo: `verificarPermiso` (y `exigirPermiso`) solo son tan confiables como el `idUsuario` que reciben — si ese `idUsuario` está suplantado, el chequeo de permiso verifica el rol de la persona equivocada. Es el mismo límite conocido, no uno nuevo: verificar permiso real no tiene sentido sin una identidad real que verificar, y eso es justo lo que queda pendiente de Identity Platform. No se "corrige" porque corregirlo sería construir el esquema de token propio que la decisión original evitó a propósito.

## Pendiente
- Sin verificación de que el rol tenga *exactamente* el permiso correcto para cada acción más fina (ej. ¿"editar_carta" debería separarse de "marcar_agotado"?) — los nombres de permiso elegidos aquí son una primera propuesta razonable, no un catálogo cerrado; el dueño puede renombrarlos o separarlos al crear los roles reales.
- Siguiente paso sugerido: armazón de `apps/web` (Next.js, PWA instalable), y luego los tickets 21/29 propiamente dichos.
