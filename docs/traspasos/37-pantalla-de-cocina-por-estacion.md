# Traspaso — Ticket 37: pantalla de cocina por estación

## Qué se construyó
- `apps/api`: `GET /cocina/estaciones` y `GET /cocina/estaciones/:id/items` (sin exigir ningún permiso especial, igual que `GET /productos` — cualquiera en la sede puede leer).
- `apps/web`: `/cocina` (elegir estación, mismo patrón que "quién soy") y `/cocina/[id]` (la pantalla real): tarjetas por ítem con color según tiempo transcurrido (verde/amarillo/rojo, umbrales de la propia estación), opacidad reducida para los ya "listo", sonido (un beep generado con Web Audio, sin archivo nuevo) cuando aparece un ítem que no estaba en el último refresco.

## Decisión de diseño: sondeo (polling) en vez de WebSocket en vivo
El ticket originalmente planeaba usar `apps/realtime` (E1-06) para los avisos en vivo. Al construirlo se encontró que **`apps/realtime` nunca se había arrancado como servicio real**: tiene la librería (`crearServidorTiempoReal`, `enrutarEventosASalas`) y su propia prueba, pero ningún `main.ts` que lo conecte a una suscripción real de Pub/Sub y lo deje escuchando en un puerto — ni en desarrollo (`dev-seed`/docker-compose) ni en las pruebas e2e. Construir ese arranque sería, en sí mismo, un ticket aparte (conectar el emulador de Pub/Sub, manejar reconexión del lado del servidor, etc.), no una pieza menor de este.

Se optó por **sondeo cada 3 segundos** contra `GET /cocina/estaciones/:id/items` como única fuente de la pantalla: cumple igual de bien "reconexión recupera el estado por API" (de hecho es más simple: no hay "estado perdido" que recuperar, cada refresco trae el estado completo), y "sonido al llegar un ítem nuevo" (comparando los ids del refresco actual contra el anterior). Lo que SÍ queda pendiente es el aviso instantáneo (sin esperar hasta 3 segundos) que daría el WebSocket real.

## Bug real encontrado al probar a mano (antes de escribir la prueba e2e)
Al confirmar un pedido real desde la pantalla de caja y revisar la pantalla de cocina, el ítem nunca aparecía. Causa: no es un bug de este ticket — es el mismo pendiente conocido ya documentado ("sin consumidor real de Pub/Sub") aplicado por primera vez a `pedido.confirmado` en un escenario interactivo (no solo en pruebas): nada relevaba el evento hacia `aplicarPedidoConfirmado` fuera de una prueba automatizada. Se confirmó relevando el evento a mano con un script puntual — la pantalla mostró el ítem correctamente en cuanto el dato existió, probando que el código de la pantalla en sí funciona. `setup-db.mjs`/`dev-seed.mjs` ya resuelven este relevo para eventos que existen AL SEMBRAR (como `producto.creado`); para eventos que nacen durante una prueba (como `pedido.confirmado` al confirmar un pedido), el relevo vive en el propio `cocina.spec.ts`, que lo hace después de confirmar, igual que haría un consumidor real.

## Pendiente
- Arranque real de `apps/realtime` (bootstrap + Pub/Sub) — permitiría cambiar el sondeo por avisos instantáneos. No es parte de este ticket.
- Consumidor real de Pub/Sub para `pedido.confirmado` (y los demás eventos) hacia Cocina — mismo pendiente que Pedidos ya tiene para `producto.creado`.
