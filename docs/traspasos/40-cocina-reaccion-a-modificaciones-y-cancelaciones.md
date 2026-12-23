# Traspaso — Ticket 40: Cocina reacciona a modificaciones y cancelaciones

## Qué se construyó
- Nuevo estado `retirado` en `items_cocina` (migración 0004): una línea quitada o un pedido cancelado no borra el ítem, lo marca "retirado" — queda visible para la estación y ya no vuelve a sonar (su id ya era conocido por la pantalla).
- `aplicarPedidoModificado(pool, evento)`: por cada cambio —
  - `agregado`: resuelve la estación de la línea nueva con la misma lógica de combos/ruteo de `aplicarPedidoConfirmado` (resuelto antes de abrir la transacción, mismo criterio anti-deadlock).
  - `quitado`: marca "retirado" todos los ítems de ese producto en el pedido, sin importar su estado (incluso si ya estaban "listo").
  - `cantidad_cambiada`: actualiza `cantidad` en el ítem existente, salvo que ya esté "retirado".
- `aplicarPedidoCancelado(pool, evento)`: marca "retirado" todos los ítems del pedido.

## Decisión de diseño: `pedido.modificado` ahora lleva `canal`
Para resolver la estación de una línea *agregada* por una modificación hace falta el canal (las reglas de ruteo pueden depender de él, ticket 35/36) — pero ni el evento `pedido.modificado` ni `items_cocina` lo guardaban. Se agregó `canal` (obligatorio) al contenido de `pedido.modificado`, igual que ya se hizo con `pedido.confirmado` en el ticket 36: `modificarPedido` ahora también selecciona `canal` de la fila del pedido y lo publica. Extensión aditiva — ningún consumidor existente se rompe.

## Ambigüedad real, no resuelta: ¿el mismo PIN de "devoluciones" también aquí?
La revisión de seguridad automática sobre el ticket 39 señaló que `POST /cocina/items/:id/devolver` no pide PIN, a diferencia de `/listo`. Es la misma ambigüedad que ya quedó documentada en el traspaso 39 (si "devoluciones" en `docs/00-decisiones-que-prevalecen.md` se refiere a esto o a devoluciones de dinero/producto). Este ticket no cambia esa decisión — la reacción aquí es automática (consumidor de eventos), no una acción de un usuario con botón propio, así que no aplica PIN de ningún tipo.

## Pendiente
- Sin pantalla que muestre un ítem "retirado" de forma distinta a los demás (hoy la pantalla de estación del ticket 37/38/39 no filtra ni resalta este estado) — no había criterio de pantalla en este ticket, solo que el dato "quede visible, no se borre en silencio"; queda disponible por la API para cuando se construya esa vista.
