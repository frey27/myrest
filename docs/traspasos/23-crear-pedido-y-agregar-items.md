# Traspaso — Ticket 23: Crear pedido y agregar ítems

## Qué se construyó
Segundo módulo de negocio, `modules/pedidos`.

### El punto arquitectónico más importante de este ticket
Pedidos necesita precio y disponibilidad de un producto para copiarlos a una línea y para rechazar un agotado. Pedidos **no puede importar ni consultar las tablas de Carta** (CLAUDE.md, regla 2: un módulo es dueño de sus tablas, los módulos se hablan por contratos públicos o eventos). La única fuente permitida es el catálogo de eventos: `producto.creado`/`producto.actualizado`/`producto.agotado`/`producto.repuesto` (docs/referencia/04-catalogo-de-eventos.md, fila "Pedidos").

Por eso este ticket construyó, antes que nada, `espejoProductos.ts`: un espejo local de solo lo que Pedidos necesita (`nombre`, `precio`, `disponible`), mantenido por cuatro funciones puras (`aplicarProductoCreado`/`aplicarProductoActualizado`/`aplicarProductoAgotado`/`aplicarProductoRepuesto`) que reciben un evento ya entregado y lo aplican, usando `consumeOnce` (`@myrest/idempotency`, ticket 09) para que reentregas no lo dupliquen. **Lo que NO se construyó aquí**: la suscripción real a Pub/Sub que entrega esos eventos a estas funciones. Las pruebas los invocan directamente con payloads sintéticos (como lo haría un trabajador real), igual que las propias pruebas de `packages/consumer` prueban su mecanismo genérico sin una suscripción real. Conectar esto a una suscripción de verdad en `apps/worker` es trabajo pendiente, de un ticket aparte, no de este.

### Carta propiamente de Pedidos
- `crearPedido`: abre un pedido (`salon`/`llevar`/`delivery`), número correlativo por sede y por día (contador atómico, mismo patrón `UPDATE...RETURNING` del código de producto del ticket 19), idempotente por `claveIdempotencia` (primero un `SELECT` directo —cubre el caso común de un reintento secuencial—, y si dos solicitudes llegan a la vez, la restricción `UNIQUE (sede_id, clave_idempotencia)` hace fallar al perdedor de la carrera con SQLSTATE `23505`, que se traduce a releer y devolver la fila del ganador en vez de un error crudo). Publica `pedido.creado` con exactamente los campos del catálogo.
- `agregarItem`: lee el espejo local (nunca Carta), rechaza con `ProductoAgotadoError` si no existe o no está disponible, copia `nombre`/`precio` a la línea en ese instante.
- `obtenerPedido`: pedido + sus ítems.
- Migración `0001_pedidos.sql`: `productos_espejo`, `pedido_contadores`, `pedidos`, `pedido_items` — todas con RLS por `sede_id`. `pedido_items.pedido_id` usa clave foránea **compuesta** `(sede_id, pedido_id) REFERENCES pedidos (sede_id, id)` desde el principio (lección del hallazgo de seguridad del ticket 19: nunca una FK de una sola columna entre tablas que llevan sede_id).

## Decisiones de alcance, no inventado
- **`estado` de pedido solo admite `'borrador'`** en este ticket (mismo criterio que `'agotado'` en el ticket 19/20): confirmar un pedido (ticket 24) es quien primero necesita `'enviado'` y amplía el `CHECK`.
- **Sin soporte de variante elegida todavía.** La "Qué construir" de la épica original menciona "variante elegida", pero `producto.creado`/`producto.actualizado` (tal como quedaron definidos en el ticket 19, fieles al catálogo de eventos) **no llevan variantes en su contenido** — ninguna variante, combo o extra se publica en un evento, son detalle interno de Carta. Sin ese dato, Pedidos no tiene cómo validar ni ajustar el precio por variante sin una consulta cruzada prohibida. No se inventó un mecanismo nuevo para esto; si el piloto lo necesita, es una decisión de diseño aparte (ampliar el contenido del evento, o resolverlo de otra forma) que hay que tomar explícitamente, no asumir.
- **"Fecha" del correlativo usa el día UTC del servidor, no el día local de la sede.** Section 5 no lo pide explícitamente para este criterio y resolverlo bien requeriría que Pedidos también espejara `zona_horaria` desde `local.creado` — fuera de alcance de este ticket, documentado como simplificación conocida en la propia migración.
- Sin verificación de permiso de quien llama a `crearPedido`/`agregarItem` — mismo patrón sin resolver que todos los tickets anteriores de negocio (14, 16, 17, 18, 19, 20).

## Pendiente
- Ticket 24 (confirmar pedido y enviarlo a cocina) es el siguiente de la cadena; depende de este.
- Conectar `espejoProductos.ts` a una suscripción real de Pub/Sub en `apps/worker` — sin esto, el espejo de Pedidos nunca se actualiza con cambios reales de Carta fuera de las pruebas.
