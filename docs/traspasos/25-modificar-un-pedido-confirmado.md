# Traspaso — Ticket 25: Modificar un pedido confirmado

## Qué se construyó
`modificarPedido(pool, { sedeId, pedidoId, autorizadoPor, agregar?, quitar?, cambiarCantidad? })` en `modules/pedidos/src/pedidos.ts`: agrega, quita o cambia la cantidad de ítems de un pedido ya `'enviado'` a cocina.

- **Nada se borra.** `pedido_items` ganó dos columnas (`version`, `vigente`, migración `0003_modificar_pedido.sql`). Quitar una línea la marca `vigente = false` (nunca `DELETE`); cambiar una cantidad marca la línea anterior `vigente = false` e inserta una nueva con `version + 1`, `vigente = true`. El historial completo queda en la tabla; `obtenerPedido` y `confirmarPedido` ahora filtran `WHERE vigente = true` (antes no lo hacían — no era un bug alcanzable todavía porque nada escribía `vigente = false`, pero se corrigió a la vez que se agregó la columna, no después).
- **Autorización siempre requerida.** Esta función solo opera sobre un pedido `'enviado'`; `autorizadoPor` (el id del encargado que ya verificó su PIN) es obligatorio y se rechaza si falta. Pedidos no reimplementa la verificación de PIN de Identidad — regla 2 de `CLAUDE.md`, mismo principio que ya se aplicó al espejo de productos del ticket 23. `autorizadoPor` también queda como `actor` del evento publicado.
- Publica `pedido.modificado` con exactamente los campos del catálogo: `id_pedido`, `cambios[]` (`tipo: 'agregado'|'quitado'|'cantidad_cambiada'`, `id_producto`, `nombre`, `cantidad?`, `precio_unitario?`), `total_nuevo`, `autorizado_por`. El `contenido` se valida con `contenidoPedidoModificado.parse(...)` antes de publicarlo (mismo hábito que el ticket 24 introdujo para `pedido.confirmado`).

## Simplificación deliberada, documentada antes de implementar
"Ya está en preparación" (la redacción original del ticket) se trata como "ya fue enviado a cocina" (`estado = 'enviado'`). Pedidos no tiene un estado más fino todavía — eso depende de que Cocina (épica E6, no existe) publique sus propios eventos de preparación, que Pedidos tendría que espejar igual que espeja los de Carta. Mientras Cocina no exista, cualquier pedido `'enviado'` se trata como "ya en cocina" a efectos de exigir autorización. Antes de confirmar (`'borrador'`), la edición sigue siendo libre vía `agregarItem` (ticket 23, sin autorización) — se agregó una prueba en este ticket que lo confirma de nuevo, cruzando con el ticket 23.

También se corrigió, antes de implementar, la redacción original del propio ticket 25 (que pedía que `pedido.modificado` indicara "a qué estaciones afecta"): el catálogo de eventos no incluye estación en `pedido.modificado`, igual que ya se encontró para `pedido.confirmado` en el ticket 24 — mismo hallazgo, misma causa raíz (ver la nota "Pendiente, no inventado" del ticket 24), no se repite la explicación completa aquí.

## Pendiente
- La pregunta abierta del ticket 24 (estación y descomposición de combos) sigue sin resolver y también afecta a este evento.
- Sin verificación de permiso de quien llama a `modificarPedido` más allá de exigir `autorizadoPor` — mismo patrón sin resolver que el resto; una vez que exista un sistema real de sesiones, haría falta además verificar que ese `autorizadoPor` sea realmente quien afirma ser (hoy es un valor que cualquiera puede pasar, exactamente como `motivo` en el ticket 24 antes de su corrección — pero a diferencia de `motivo`, no hay una verificación posible de agregar aquí todavía sin ese sistema de sesiones real; queda documentado, no inventado).
- El "porcentaje retenido" y el resto del parámetro de edición configurable que mencionaba la épica original (permitido o no, motivo obligatorio) no se construyeron — no hay ticket propio ni criterio que los exija todavía.
- Siguiente paso sugerido: ticket 26 (cancelar pedido con PIN) o 28 (venta forzada).
