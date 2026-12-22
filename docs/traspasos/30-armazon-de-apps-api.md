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

## Pendiente
- Sin verificación de permiso más fina que "pertenece a la sede" (ej. que el rol del usuario le permita editar precios) — mismo patrón sin resolver del resto del proyecto, ahora con una superficie HTTP real donde sí importa.
- Siguiente paso sugerido: armazón de `apps/web` (Next.js, PWA instalable), y luego los tickets 21/29 propiamente dichos.
