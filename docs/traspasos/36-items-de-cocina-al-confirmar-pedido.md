# Traspaso — Ticket 36: ítems de cocina al confirmar un pedido

## Qué se construyó
- `producto.creado`/`producto.actualizado` (Carta) ahora incluyen `es_combo`/`componentes` (ambos opcionales); `actualizarProducto` siempre reenvía la estructura actual del combo, aunque la edición en sí no la toque.
- `pedido.confirmado` (Pedidos) ahora incluye `canal` — necesario para que Cocina resuelva rutas que dependen del canal (ej. ensalada salón vs. llevar, ticket 35).
- `modules/cocina/espejoProductos.ts`: espejo propio de Carta (igual patrón que el de Pedidos), con nombre, categoría y estructura del combo.
- `modules/cocina/items.ts`: `aplicarPedidoConfirmado`, idempotente (`@myrest/idempotency`, mismo patrón que el resto del proyecto). Por cada línea: si es un combo, crea un ítem por componente (cada uno resolviendo su propia estación); si no, un ítem para la línea completa. `listarItemsDeEstacion` para la pantalla del ticket 37.

## Bug real encontrado por las propias pruebas (TDD, antes de tocar código de Cocina)
Al escribir la prueba de `producto.actualizado` con combo, la primera corrida falló: el campo `es_combo` llegaba `undefined` en el evento publicado, aunque `actual.es_combo` era `true` justo antes de construir el `contenido`. Causa: se agregó `es_combo`/`componentes` al esquema de `contenidoProductoCreado`, pero no al de `contenidoProductoActualizado` — `zod` descarta en silencio cualquier clave que el esquema no declare. Corregido agregando los mismos campos a ambos esquemas.

## Decisión de diseño documentada (no una pregunta de negocio)
`docs/referencia/03-mvp-modulos-y-reglas.md` (sección 7) describe un caso más rico que el de este ticket: un producto **no combo** puede tener un acompañamiento con estación propia (pollo → horno, su papa → freidoras) **vendido en la misma línea** — es decir, Cocina tendría que dividir también líneas no-combo si el producto tiene acompañamientos. Este ticket **no lo cubre**: solo divide combos (`es_combo`/`componentes`), no acompañamientos (`producto_acompanamientos`, un concepto distinto en Carta). Implementarlo exigiría que Carta publique también los acompañamientos de cualquier producto (no solo de combos) — mismo patrón de extensión de evento que `es_combo`, pero no estaba en el alcance mínimo de "crear un ítem por línea, dividir un combo por componente" que pedía el criterio original. Queda como hallazgo documentado, no una pregunta de negocio (el dueño ya la resolvió el 2026-12-22): es una ampliación de alcance pendiente, no un bug.

## Hallazgos de seguridad sobre el commit
Revisión automática tras el push, 2 hallazgos, ambos corregidos:

1. **[Medio] Bloqueo mutuo posible con un pool pequeño.** `aplicarPedidoConfirmado` pedía una segunda conexión del mismo pool (`resolverEstacion`) mientras ya tenía una reservada dentro de la transacción principal — con pocas conexiones disponibles, varias ejecuciones concurrentes podían bloquearse entre sí esperando una conexión que la otra tenía tomada. Corregido: ahora se resuelven TODAS las líneas (espejo + estación) antes de abrir la transacción de escritura; la transacción solo hace los `INSERT`, sin pedir ninguna conexión adicional mientras está abierta.
2. **[Medio] Una línea sin rutear desaparecía en silencio.** Si el espejo de Cocina no se había enterado todavía de un producto, o si no había ninguna estación resuelta (ni regla ni por defecto), la línea simplemente se omitía — un pedido real perdía un ítem sin que nadie se enterara. Corregido: ahora lanza `ItemCocinaSinRutaError` en vez de omitir la línea, para que el consumidor de eventos (cuando exista, con `@myrest/consumer`) la reintente o la mande a la cola de errores, nunca que se pierda callada.

## Pendiente
- División de acompañamientos de productos no-combo en ítems separados (ver arriba).
- Pantalla de cocina por estación (ticket 37) — `listarItemsDeEstacion` ya está listo para consumirse.
