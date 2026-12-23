# Traspaso — Ticket 29: Pantalla de toma de pedidos

## Qué se construyó
`apps/web/src/app/pedidos/nuevo/page.tsx`: grid de productos (clic agrega al pedido en curso), selector de canal (Salón/Llevar/Delivery, con los campos que cada uno necesita), ítems con cantidad +/-, total, botón "Enviar a cocina". Al enviar: `crearPedido` → `agregarItem` por cada línea → `confirmarPedido` (motivo `'ordenar'`, el único que la sede piloto acepta sin configurar nada más — su parámetro "cuándo pasa a cocina" no está configurado, así que usa el valor por defecto `al_ordenar`).

Nueva navegación compartida (`apps/web/src/app/navegacion.tsx`) con dos enlaces (Carta / Nuevo pedido), oculta en la pantalla "quién soy".

## Reintento sin duplicar: alcance exacto
El criterio dice "se apoya en la idempotencia del ticket 23" — y eso es literal, no una promesa más amplia. `crearPedido` tiene una `claveIdempotencia` real (generada una vez por borrador, reutilizada en cada reintento): si la conexión se cae justo ahí, reintentar es **seguro de verdad**, el servidor devuelve el mismo pedido en vez de crear uno nuevo. `agregarItem`, en cambio, **no** tiene ninguna clave de idempotencia (cada llamada inserta una fila nueva, sin excepción) — así que el reintento automático solo se dispara para el paso de creación del pedido, el único que de verdad lo soporta. Si la conexión se corta durante `agregarItem` o `confirmarPedido`, la pantalla muestra el error y deja la decisión a quien la usa, en vez de prometer una garantía que no existe. No se inventó una clave de idempotencia nueva para `agregarItem` — eso es trabajo de Pedidos, no de esta pantalla, y no lo pedía ningún criterio.

Probado con un caso real en Playwright: `context.setOffline(true)`, clic en "Enviar a cocina" (falla la petición de red), `setOffline(false)` (el navegador dispara el evento `online`, la pantalla reintenta sola), y se confirma contra la base de datos que se creó exactamente un `pedido.creado` — nunca dos.

## Bug real encontrado y corregido: Pedidos nunca se enteraba de los productos de Carta
Al probar el flujo completo a mano en el navegador (antes de escribir ninguna prueba), `agregarItem` rechazaba cualquier producto con "no está disponible" — porque `espejoProductos` de Pedidos (su copia local de qué productos existen) nunca se llena fuera de las pruebas: no hay un consumidor real de Pub/Sub todavía (pendiente conocido desde el ticket 23), y `scripts/dev-seed.mjs`/`tests/e2e/setup-db.mjs` solo creaban productos en Carta, nunca los relevaban al espejo de Pedidos. Corregido en ambos scripts: después de crear los productos, se leen los eventos `producto.creado` reales que `crearProducto` ya dejó en el outbox (`consultarPorSede`) y se aplican al espejo (`aplicarProductoCreado`) — el mismo relevo manual que ya hacían las pruebas de `apps/api`, pero a partir del evento real, no uno reconstruido a mano.

## Hallazgos de seguridad sobre el commit
- **[Medio, corregido] Dos envíos concurrentes**: un clic manual en "Enviar a cocina" y el reintento automático al reconectar podían dispararse casi a la vez. Corregido con una bandera (`enviandoRef`) que deja solo un envío en curso.
- **[Medio, corregido] Estado obsoleto al reintentar**: canal/mesa/dirección/zona/teléfono seguían editables mientras un envío estaba en curso o pendiente de reconexión — cambiarlos ahí no tiene ningún efecto en el pedido que ya se intentó crear (crearPedido solo se llama una vez por borrador), así que dejar los campos editables hacía parecer que sí lo tenía. Corregido: se bloquean en cuanto empieza el envío.
- **[Medio, documentado, no corregido] `agregarItem` sin clave de idempotencia**: ya señalado arriba ("Reintento sin duplicar: alcance exacto") antes de que llegara esta revisión — no es un hallazgo nuevo. Agregarla es trabajo de `modules/pedidos` (una restricción única y que `confirmarPedido` devuelva los totales ya guardados si el pedido ya se envió), no de esta pantalla, y ningún criterio de este ticket lo pedía.

## Decisiones de alcance, no inventado
- Sin pestañas de categoría ni "Favoritos" del prompt de Figma original — los criterios de este ticket no los piden; el buscador ya cubre "encontrar un producto rápido".
- Un total "en curso" se calcula en el cliente (suma de precio×cantidad) solo para mostrarlo mientras se arma el pedido — el total real, el único que cuenta, lo calcula `confirmarPedido` en el servidor y es el que se muestra al final.

## Pendiente
- Sin pantalla de lista de pedidos del día ni detalle de un pedido (prompts 4 y 5 del Figma original) — no los pedía ningún ticket todavía.
