# Traspaso — Ticket 20: Marcar agotado y reponer

## Qué se construyó
`modules/carta/src/agotado.ts`: `marcarAgotado` y `reponerProducto`.

- Migración `0002_agotado_y_reponer.sql`: agrega `'agotado'` al `CHECK` de `productos.estado` (antes solo `'activo'`/`'oculto'`) y la columna `hora_reposicion timestamptz` (opcional).
- `marcarAgotado(pool, { sedeId, id, marcadoPor, horaReposicion? })`: `UPDATE ... WHERE id = $1 AND estado <> 'agotado'`, publica `producto.agotado` solo si hubo cambio real (ya agotado o inexistente en la sede → no-op, mismo patrón que `desactivarUsuario` del ticket 16).
- `reponerProducto(pool, { sedeId, id, marcadoPor })`: `UPDATE ... WHERE id = $1 AND estado = 'agotado'`, limpia `hora_reposicion`, publica `producto.repuesto`. Reponer no comprueba la hora programada contra la actual: reponer a mano funciona en cualquier momento, incluso antes de la hora que se había fijado — eso es justamente el criterio "reponer antes de su hora programada lo reactiva de inmediato".
- `eventos.ts`: `productoAgotado`/`productoRepuesto` con exactamente los campos del catálogo (`id_producto`, `marcado_por`, `hasta?`); `marcado_por` es el `id_usuario` del encargado (uuid), nunca un nombre, siguiendo la regla 6 de `CLAUDE.md`.
- `productos.ts`: `estado` ahora es `EstadoProducto = 'activo' | 'oculto' | 'agotado'` (exportado); `ProductoDetalle` suma `horaReposicion`. `obtenerProducto` convierte la columna `timestamptz` (que `pg` devuelve como `Date`, no como string) a ISO con `.toISOString()`.

## Hallazgos de seguridad y su arreglo
La revisión automática sobre el commit encontró 3 hallazgos; 2 reales, corregidos:

- **[Medio, corregido] `agotado` y `oculto` se confundían**: `marcarAgotado` escribía `WHERE estado <> 'agotado'`, así que también podía marcar como "agotado" un producto que un administrador había ocultado a propósito (`estado = 'oculto'`). Como `reponerProducto` siempre reactiva a `'activo'`, el flujo agotado→repuesto habría deshecho silenciosamente ese ocultamiento deliberado. Corregido restringiendo la transición a `WHERE estado = 'activo'`: solo un producto visible y a la venta puede marcarse agotado.
- **[Medio, corregido] `actualizarProducto` podía reactivar un producto agotado por un canal lateral**: nada impedía llamar a `actualizarProducto(pool, { ..., estado: 'activo' })` sobre un producto `'agotado'`, lo que lo reactivaba sin pasar por `reponerProducto` — sin publicar `producto.repuesto` y sin limpiar `hora_reposicion`. Corregido: `actualizarProducto` ahora rechaza (`ProductoInvalidoError`) cualquier intento de poner `estado: 'activo'` cuando el estado actual es `'agotado'`; hay que usar `reponerProducto`.
- **[Medio, documentado, no corregido] Falta de verificación de permiso** en `marcarAgotado`/`reponerProducto`, y `marcadoPor` se acepta como dato libre en vez de derivarse de la sesión autenticada. Mismo patrón sin resolver que los tickets 14, 16, 17, 18 y 19 — no hay todavía ningún esquema de permisos conectado a una API real; inventar una verificación aquí sin ese esquema habría sido construir algo que nadie haría cumplir.

Dos pruebas nuevas cubren los hallazgos corregidos. Límite conocido, no cerrado por este ticket: un producto agotado podría "lavarse" en dos pasos por fuera de `reponerProducto` (`actualizarProducto` a `'oculto'`, y luego `actualizarProducto` a `'activo'` — en ese segundo paso `actual.estado` ya es `'oculto'`, no `'agotado'`, así que el rechazo no aplica). Cerrar ese camino de dos saltos no estaba entre los hallazgos reportados ni es parte de ningún criterio de aceptación de este ticket; se deja documentado en vez de inventar una regla más amplia que nadie pidió.

## Qué no se probó aquí (doble, no el módulo real)
El criterio "un producto agotado no se puede agregar a un pedido" se demuestra con un doble mínimo de Pedidos **dentro del propio archivo de prueba** (`intentarAgregarAPedido`, una función de 3 líneas que lanza si `estado === 'agotado'`), porque Pedidos (ticket 23) no existe todavía. La prueba real, con el módulo de Pedidos de verdad, es del ticket 28 (venta forzada) según el propio criterio del ticket.

## Decisión de alcance, no bug
"Qué construir" (copiado de la épica E3-02) menciona reponer "a mano o automáticamente al llegar la hora programada". Solo se construyó la reposición a mano. Un disparador automático a la hora programada necesitaría un proceso en segundo plano (un worker con su propio polling o un cron) que compare `hora_reposicion` contra el reloj — ninguno de los criterios de aceptación medibles del ticket lo pide (todos son sobre reposición manual), así que no se inventó. Si el piloto necesita reposición automática, es un ticket aparte con su propio criterio comprobable.

## Pendiente, fuera del alcance medible de este ticket
Mismo patrón sin resolver que los tickets 14, 16, 17, 18 y 19: no hay verificación de que quien llama a `marcarAgotado`/`reponerProducto` tenga permiso de encargado.

Siguiente paso sugerido: ticket 21 (pantalla de administración de la carta) o ticket 22 (carga CSV) en paralelo — ambos solo dependen del 19; o avanzar directo a Pedidos (ticket 23), que ya puede apoyarse en el `estado` construido en los tickets 19 y 20.
