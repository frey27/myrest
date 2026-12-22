# 30 — Armazón de apps/api

Etapa: 1 · Épica: (no está en `docs/referencia/07-tickets-originales.md`; infraestructura de API que los tickets 21/29 dan por existente)

## Qué construir
Servidor HTTP real en `apps/api` (Fastify): verificación de salud, sesión sin firmar `{sedeId, idUsuario}` por cabecera (mismo criterio ya documentado y decidido en el ticket 15 para Tiempo real — no se construye ningún esquema de token propio, eso se delega a Identity Platform más adelante), y las rutas mínimas que los tickets 21 y 29 van a necesitar, envolviendo funciones de módulo que ya existen:
- `PATCH /productos/:id` → `actualizarProducto` (Carta)
- `POST /productos/:id/agotado` → `marcarAgotado` (Carta)
- `POST /productos/:id/reponer` → `reponerProducto` (Carta)
- `POST /pedidos` → `crearPedido` (Pedidos)
- `POST /pedidos/:id/items` → `agregarItem` (Pedidos)
- `POST /pedidos/:id/confirmar` → `confirmarPedido` (Pedidos)

No incluye "listar/buscar productos" (no existe esa función en Carta todavía — es lógica de negocio nueva, le toca al ticket 21, no a este armazón).

## Bloqueado por
- 18 (parámetros), 20 (agotado/reponer), 24 (confirmar pedido)

## Estado
hecho

## Criterios de aceptación
- [x] Una petición sin `x-sede-id`/`x-usuario-id` se rechaza (401)
- [x] `idUsuario` que no pertenece a `sedeId` (`perteneceASede`, ya construido en Identidad) se rechaza (403) — mismo chequeo que ya hace Tiempo real antes de unir una conexión a su sala
- [x] Cada ruta llama a la función de módulo real correspondiente y devuelve su resultado o su error de dominio como un código HTTP razonable (400/404), nunca un 500 crudo
- [x] `GET /salud` responde sin necesitar sesión
- [x] Pruebas escritas desde estos criterios (con Postgres efímero real, como el resto del proyecto)
- [x] CI en verde
- [x] Nota de traspaso escrita
