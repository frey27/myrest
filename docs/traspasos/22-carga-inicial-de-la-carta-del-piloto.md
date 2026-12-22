# Traspaso — Ticket 22: Carga inicial de la carta del piloto

## Qué se construyó
`modules/carta/src/importarCsv.ts`, dos funciones:

- `previsualizarImportacionCsv(contenidoCsv)`: valida sin tocar la base de datos. Columnas `categoria; producto; precio` separadas por `;` (no `,`: la coma ya la usa el precio como decimal — "3,5" — mismo criterio que usa Excel en configuración regional de Perú/España; se encontró este choque real al escribir la primera prueba con `,` como separador de columna y precio decimal a la vez, antes de llegar a implementarlo con `;`). Cada fila queda `{ fila, estado: 'lista', categoria, producto, precio }` o `{ fila, estado: 'error', error, ... }`, pensada para la vista previa.
- `confirmarImportacionCsv(pool, { sedeId, contenidoCsv })`: revalida todo el CSV primero — si cualquier fila tiene error, lanza `ImportacionCsvInvalidaError` (con la lista de filas y errores) sin crear nada, ni siquiera las filas válidas. Si todo valida, reutiliza `crearCategoria`/`crearProducto` (tickets 19) fila por fila: una categoría con el mismo nombre ya existente no se vuelve a crear, un producto con el mismo nombre dentro de la misma categoría tampoco — así repetir la misma importación no duplica nada.

## Decisión de negocio resuelta antes de implementar
El ticket estaba `needs-info`: `docs/carta-las-nieves.md` (26 productos, 5 categorías) es la semilla de prueba del proyecto, pero el sitio real de la pollería (pollerialasnieves.com) muestra 13 categorías — no estaba claro cuál era la carta real a cargar en el piloto. El dueño resolvió: se usa la semilla de 26 productos como carta real, porque la carta es editable desde el día uno (se pueden crear categorías y agregar productos en cualquier momento, tickets 19/21) — no hace falta esperar a confirmar un menú "definitivo"; se ajusta cuando se presente el MVP si hace falta.

## Decisiones de alcance, no inventado
- No se construyó la pantalla real (sigue dependiendo del frontend, igual que los tickets 21/29) — solo el mecanismo de `modules/carta`, probado con el contenido de un CSV como string, tal como lo recibiría una futura ruta de subida de archivo.
- Dedup de categoría por nombre exacto contra las categorías **activas** de la sede (reutiliza `listarCategorias`, que ya filtra por `activa = true`); una categoría desactivada con el mismo nombre se recrearía en una reimportación — caso no cubierto por ningún criterio, no se inventó una regla para eso.
- Dedup de producto por nombre exacto dentro de la misma categoría (consulta propia de este archivo, no hay una función pública de "buscar producto por nombre" en `productos.ts` — no se agregó una para este único uso).
- Cada categoría/producto se crea con su propia llamada a `crearCategoria`/`crearProducto` (cada una ya transaccional por sí misma, ticket 19), no en una única transacción gigante para todo el CSV — ningún criterio exige esa atomicidad más fuerte, y la validación completa antes de escribir ya cubre "una fila errónea no carga nada".

## Pendiente
- Sin verificación de permiso de quien llama a `confirmarImportacionCsv` — mismo patrón sin resolver que el resto.
- Con el ticket 22 resuelto, de Etapa 1 solo quedan: 21/29 (pantallas reales, sin frontend) y 27 (bloqueado por Cocina, épica E6).
