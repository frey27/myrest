# Traspaso — Ticket 28: Venta forzada de producto agotado

## Qué se construyó
`agregarItemForzado(pool, { sedeId, pedidoId, idProducto, cantidad, nota?, autorizadoPorEncargado })` en `modules/pedidos/src/pedidos.ts`, junto a `agregarItem` (ticket 23) sin reemplazarla:

- `autorizadoPorEncargado` siempre obligatorio (se rechaza vacío) — a diferencia de `agregarItem`, que sigue rechazando un producto agotado sin ninguna excepción. La prueba de este ticket confirma con el **flujo real** de `agregarItem` (no un doble) que sigue rechazando sin PIN, como pide el criterio explícitamente.
- No repite el chequeo `!producto.disponible` de `agregarItem` — esa es justamente la validación que esta función existe para saltarse, con autorización. Solo rechaza si el producto no existe en el espejo en absoluto (nunca llegó su `producto.creado`): no tiene sentido "forzar" la venta de algo que Pedidos no conoce.
- Marca el pedido con `pedidos.tiene_venta_forzada = true` (columna nueva, migración `0005_venta_forzada.sql`).
- Publica `venta_forzada.registrada` con exactamente los campos del catálogo (`id_pedido`, `id_producto`, `autorizado_por`), `actor` = el encargado que autorizó (a diferencia de `cancelarPedido`, aquí no hay una persona "que pidió" distinta de quien autoriza — quien ejecuta la venta forzada es el mismo encargado con su PIN, no hay dos roles que separar).

## Alcance
Solo opera sobre un pedido `'borrador'` (mismo alcance que `agregarItem`, ticket 23 — el ticket 28 solo está "bloqueado por 23", no por 24/25). Forzar la venta de un producto agotado en un pedido ya confirmado (`'enviado'`) no se construyó aquí; si hace falta, sería una extensión de `modificarPedido` (ticket 25) en un ticket aparte.

## Hallazgos de seguridad sobre el commit
La revisión automática encontró 3 hallazgos; 2 corregidos:

- **[Medio, documentado, no corregido] Autorización no verificable**: mismo hallazgo que los tickets 25 y 26 (`autorizadoPorEncargado` es un id que cualquiera puede pasar); no se repite la explicación, ver el traspaso del ticket 25.
- **[Medio, corregido] La función no exigía que el producto estuviera realmente agotado**: solo rechazaba si el producto no existía en el espejo en absoluto, pero aceptaba uno perfectamente disponible — permitiendo "forzar" ventas que no necesitaban forzarse en absoluto, diluyendo lo que significa un registro de `venta_forzada.registrada`. Corregido: ahora rechaza explícitamente si `producto.disponible` es verdadero, dirigiendo a `agregarItem` en su lugar.
- **[Medio, corregido] Vacío de auditoría / repudiación**: igual que el ticket 26, `actor` usaba directamente `autorizadoPorEncargado`, sin lugar para registrar que quien pide la venta forzada (un mesero, por ejemplo) puede ser distinto de quien la autoriza con su PIN (el encargado). Corregido: se agregó `idUsuario` (obligatorio, quien pide la acción) como parámetro nuevo; `actor` ahora es `idUsuario`, `autorizado_por` en el contenido del evento sigue siendo el encargado.

## Pendiente
- Siguiente paso sugerido: ticket 22 (carga inicial de la carta, marcado `needs-info`) o retomar la pregunta abierta del ticket 24 antes de construir Cocina (épica E6), de la que depende el ticket 27.
