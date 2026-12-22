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
La revisión automática hizo dos pasadas sobre este ticket y encontró 5 hallazgos en total; 4 corregidos:

Primera pasada (3 hallazgos, 2 corregidos):
- **[Medio, documentado, no corregido] Autorización no verificable**: mismo hallazgo que los tickets 25 y 26 (`autorizadoPorEncargado` es un id que cualquiera puede pasar); no se repite la explicación, ver el traspaso del ticket 25.
- **[Medio, corregido] La función no exigía que el producto estuviera realmente agotado**: solo rechazaba si el producto no existía en el espejo en absoluto, pero aceptaba uno perfectamente disponible — permitiendo "forzar" ventas que no necesitaban forzarse en absoluto, diluyendo lo que significa un registro de `venta_forzada.registrada`. Corregido (primera vuelta): rechaza explícitamente si `producto.disponible` es verdadero, dirigiendo a `agregarItem` en su lugar.
- **[Medio, corregido] Vacío de auditoría / repudiación**: igual que el ticket 26, `actor` usaba directamente `autorizadoPorEncargado`, sin lugar para registrar que quien pide la venta forzada (un mesero, por ejemplo) puede ser distinto de quien la autoriza con su PIN (el encargado). Corregido: se agregó `idUsuario` (obligatorio, quien pide la acción) como parámetro nuevo; `actor` ahora es `idUsuario`, `autorizado_por` en el contenido del evento sigue siendo el encargado.

Segunda pasada (sobre la corrección anterior), 1 hallazgo real más, corregido:
- **[Medio, corregido] El chequeo "no disponible" confundía oculto con agotado**: `producto.disponible` en el espejo de Pedidos mezclaba dos señales de Carta en un solo booleano, porque `producto.actualizado` solo manda `activo: estado === 'activo'` — ni oculto ni agotado se distinguen ahí, ambos llegan como `activo: false`. Con el chequeo `if (producto.disponible) throw`, un producto simplemente **oculto** (retirado de la carta por el dueño, por cualquier otra razón) pasaba la validación como si estuviera agotado, dejando que el PIN de un encargado se usara para vender algo que el dueño decidió esconder, no algo sin stock. Corregido de raíz: `productos_espejo` separa `activo` (lo que ya traía, renombrado) de `agotado` (columna nueva, solo la tocan `aplicarProductoAgotado`/`aplicarProductoRepuesto`). `agregarItemForzado` ahora exige `activo && agotado` explícitamente, distinguiendo los tres casos (disponible normal, oculto, agotado). `agregarItem` sigue funcionando igual (su chequeo usa `disponible = activo && !agotado`, calculado en `obtenerProductoEspejo`).

Tercera pasada (sobre la separación activo/agotado), 2 hallazgos (la misma causa raíz descrita dos veces), corregidos:
- **[Medio, corregido] "agotado" podía quedar pegado tras un salto agotado → oculto → activo**: Carta permite pasar de `'agotado'` a `'oculto'` directamente con `actualizarProducto` (el guardado del ticket 19 solo bloquea `'agotado' → 'activo'` vía esa función, no `'agotado' → 'oculto'`), y de ahí a `'activo'` de nuevo — ninguno de los dos saltos pasa por `reponerProducto`, así que nunca se publica `producto.repuesto`. El upsert original dejaba `agotado` intacto en cualquier `producto.actualizado`, así que esta ruta dejaba el espejo con `activo=true` Y `agotado=true` a la vez — un estado que no existe en Carta (un solo `estado` enum, mutuamente excluyente) pero que el espejo de Pedidos sí podía representar por tener dos columnas independientes. Con eso, `agregarItemForzado` seguiría aceptando como "venta forzada" un producto que en realidad ya está disponible sin ninguna restricción. Corregido: el propio modelo de Carta garantiza que `activo: true` solo se publica cuando el estado es exactamente `'activo'`, lo que por definición excluye `'agotado'` — así que el upsert ahora limpia `agotado = false` cada vez que llega `activo: true`, sea cual sea la ruta por la que Carta llegó ahí.

## Pendiente
- Siguiente paso sugerido: ticket 22 (carga inicial de la carta, marcado `needs-info`) o retomar la pregunta abierta del ticket 24 antes de construir Cocina (épica E6), de la que depende el ticket 27.
