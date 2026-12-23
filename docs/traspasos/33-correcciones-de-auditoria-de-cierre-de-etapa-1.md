# Traspaso — Ticket 33: Correcciones de auditoría de cierre de Etapa 1

## Origen
`/review-stage 1` lanzó 4 auditores (pruebas unitarias, contratos, seguridad/arquitectura, sistema) sobre la Etapa 1 completa. Tres de los cuatro, de forma independiente, encontraron el mismo bug crítico; este ticket lo corrige junto con otros tres hallazgos de menor severidad que eran igual de baratos de arreglar ahora.

## Qué se corrigió

1. **Eventos de Carta con `actor` genérico.** `crearProducto`, `actualizarProducto`, `marcarAgotado` y `reponerProducto` publicaban `actor: 'sistema-carta'` fijo en código — exactamente el mismo bug que el ticket 30 (tercera ronda de seguridad) ya había encontrado y corregido en Pedidos, nunca replicado en Carta. `marcarAgotado`/`reponerProducto` ya recibían `marcadoPor`, pero ese valor nunca llegaba al campo `actor` del sobre, solo a `contenido.marcado_por`. `crearProducto`/`actualizarProducto` directamente no tenían ningún parámetro de usuario. Corregido: ambas funciones ahora exigen `idUsuario` (cambio de firma — se actualizaron todos los llamadores: `apps/api`, `confirmarImportacionCsv`, `scripts/dev-seed.mjs`, `tests/e2e/setup-db.mjs`, y las pruebas existentes); `marcarAgotado`/`reponerProducto` usan `datos.marcadoPor` como `actor` sin cambiar su firma.
2. **`producto.actualizado` no registraba el IGV anterior.** Solo incluía `precio_anterior`; el criterio del ticket 19 pide también el valor anterior cuando cambia `afectaIgv`. Corregido: se agrega `afecta_igv_anterior` al esquema y al evento cuando corresponde. Catálogo (`docs/referencia/04-catalogo-de-eventos.md`) actualizado.
3. **`pedido.creado` nunca validaba su `contenido` con zod.** A diferencia de los otros 4 eventos de Pedidos, que sí llaman `.parse()`. Corregido, y de paso se agregó la misma validación a los 4 eventos de Carta (`producto.creado/actualizado/agotado/repuesto`), que tampoco la tenían — no era parte del alcance mínimo del ticket, pero es el mismo arreglo, igual de barato, y cierra el hallazgo del auditor de contratos para Carta también.
4. **Una violación del `CHECK` de precio/cantidad nunca se traducía a un error de dominio.** A diferencia de la violación de llave foránea, que sí se traduce (`esViolacionDeClaveForanea`), terminaría como un 500 crudo. Corregido con el mismo patrón (`esViolacionDeCheck`, código SQLSTATE `23514`) en `modules/carta/src/productos.ts` (precio) y `modules/pedidos/src/pedidos.ts` (cantidad en `agregarItem`).

## Pruebas
TDD retroactivo: se hizo el cambio de firma primero (necesario para que compilara en todos los llamadores), luego se agregaron pruebas que habrían fallado con el código anterior y confirman el comportamiento nuevo — en `modules/carta/src/productos.test.ts` (actor real en creado/actualizado, IGV anterior, precio negativo rechazado), `modules/carta/src/agotado.test.ts` (actor real en agotado/repuesto), `modules/pedidos/src/pedidos.test.ts` (cantidad cero rechazada), y `apps/api/src/servidor.test.ts` (el actor real llega de punta a punta por HTTP, no solo a nivel de módulo).

## Hallazgos del `/review-stage 1` NO corregidos aquí, con su razón
- **Sin ruta HTTP ni pantalla para `modificarPedido`/`cancelarPedido`** (crítico, auditor de sistema): es alcance real, sustancial, no un bug — pasa a un ticket nuevo (34).
- **Solo el canal salón probado de punta a punta** (crítico, auditor de sistema): se resuelve junto con el ticket 34 (misma sesión de pruebas e2e).
- **Variantes "exclusivas al vender" no implementadas en Pedidos**, **combos/promos sin motor de descuentos**: ya documentados honestamente en los traspasos de los tickets 19/23/24; son alcance diferido a futuras épicas (motor de descuentos, Cocina E6), no bugs de esta etapa.
- **Tamaño táctil sin prueba automatizada**: cierto, pero de bajo valor agregar ahora (requeriría fijar viewport táctil en Playwright y medir `boundingBox()` de cada botón) frente a lo que ya se verificó a mano en el navegador en los tickets 21/29.
- **Sin límite de tasa en `apps/api`**: ya documentado como decisión pendiente en `docs/00-decisiones-que-prevalecen.md`; mitigado hoy por escuchar solo en loopback (ticket 32). Se deja como pendiente conocido, no se inventa un límite ad-hoc.
- **Sin validación de esquema en tiempo de ejecución en las rutas de `apps/api`** (zod/JSON Schema en vez de solo tipos de TypeScript): real, pero es una mejora transversal a todas las rutas, no específica de esta etapa — pendiente para una pasada dedicada.

## Pendiente
- Ticket 34: editar y cancelar un pedido desde la pantalla, con cobertura e2e de los 3 canales.
