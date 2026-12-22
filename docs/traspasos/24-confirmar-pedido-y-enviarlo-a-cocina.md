# Traspaso — Ticket 24: Confirmar pedido y enviarlo a cocina

## Qué se construyó
- `confirmarPedido(pool, { sedeId, id, motivo })` en `modules/pedidos/src/pedidos.ts`: calcula `subtotal` (suma de `precio × cantidad` de las líneas reales), `descuento` (siempre 0, ver más abajo) y `total` **en el servidor**, sobre las líneas guardadas por `agregarItem` — la función no acepta ningún total desde quien llama, así que no hay nada que "ignorar": estructuralmente no puede inventarse un total distinto al real.
- `pedido.confirmado` se publica con exactamente los campos del catálogo de eventos: `id_pedido`, `items[]` (`id_producto`, `nombre`, `cantidad`, `precio_unitario`, `notas?`), `subtotal`, `descuento`, `total`.
- `motivo: 'ordenar' | 'pagar' | 'manual'`: `confirmarPedido` lee el parámetro propio de Pedidos "cuándo pasa a cocina" (`modules/pedidos/src/parametros.ts`, tabla `pedidos_parametros`, por defecto `'al_ordenar'`) y rechaza con `PedidoInvalidoError` si `motivo` no coincide con lo configurado. Así el criterio "el pedido pasa a cocina según el parámetro configurado" queda realmente probado: quien confirma debe decir *por qué* confirma, y solo procede si es el motivo que la sede configuró.
- El pedido pasa de `'borrador'` a `'enviado'` (el `CHECK` de `estado` se amplía en la migración `0002_confirmar_pedido.sql`, mismo patrón incremental que `'agotado'` en los tickets 19/20); confirmar dos veces el mismo pedido se rechaza.
- `subtotal`/`descuento`/`total` quedan guardados también en la fila del pedido (no solo en el evento), para que `obtenerPedido` y tickets futuros (25, 26) puedan leerlos sin recalcular.

## Decisión de alcance importante, no inventado: el motor de descuentos no existe
`descuento` siempre es `0`. La sección 5 (regla 5) describe un motor de reglas completo (producto, categoría, monto, día, hora, cliente, canal, con modo de acumulación: el mejor solo / sumar / en cascada) — eso es trabajo real y sustancial, sin ticket propio todavía en la lista de Etapa 1. Calcular "el total se calcula en el servidor" no exige que el motor de descuentos exista; exige que el servidor sea la única fuente del cálculo, lo cual se cumple con descuento = 0 igual que con cualquier descuento real. Si el piloto necesita descuentos ya, hace falta un ticket aparte.

## Pregunta abierta, sin resolver (afecta a Cocina más adelante)
Antes de implementar se encontró una inconsistencia real entre la especificación original del ticket (heredada de la épica E4-02 y de las secciones 4/7 de `docs/referencia/03-mvp-modulos-y-reglas.md`, que piden que un combo se descomponga por estación "dentro del mismo evento" / "al enviarse a cocina") y el catálogo de eventos (`docs/referencia/04-catalogo-de-eventos.md`), que:
- no incluye `estación` en ninguna línea de `pedido.confirmado`, y
- no publica en ningún evento la estructura interna de un combo (`combo_componentes` es una tabla interna de Carta, construida en el ticket 19, nunca expuesta).

Ni Pedidos ni Cocina pueden conocer los componentes de un combo sin una consulta cruzada entre módulos, prohibida por la regla 2 de `CLAUDE.md`. Se corrigió el propio ticket 24 (ver su archivo) para pedir solo lo que el catálogo documenta, y se dejó la pregunta explícita para el dueño: ¿se amplía el contenido de algún evento para llevar la estructura del combo, o se resuelve de otra forma? Esto bloqueará al ticket de Cocina que reciba `pedido.confirmado` y tenga que repartir por estación (épica E6, todavía no iniciada) si no se resuelve antes.

## Pendiente, fuera del alcance medible de este ticket
- Sin verificación de permiso de quien llama a `confirmarPedido`/`establecerCuandoPasaACocina` — mismo patrón sin resolver que todos los tickets anteriores.
- Siguiente paso sugerido: ticket 25 (modificar un pedido confirmado) o 26 (cancelar con PIN), ambos dependen de este; o 28 (venta forzada), que depende de 23.
