# Cierre de Etapa 1 — qué probar a mano en las tablets

`/review-stage 1` corrió los 4 auditores sobre toda la etapa (tickets 19-32), se corrigieron los hallazgos críticos (tickets 33 y 34) y CI está en verde. Esto es lo que falta: que el dueño lo use de verdad en una tablet, siguiendo el criterio de salida de la etapa ("un pedido de cada canal se crea, confirma, edita y cancela con eventos correctos; tablet de caja usable").

## Carta (`/`)
1. Agregar un producto nuevo, editar su precio y su IGV, marcarlo agotado y reponerlo. Confirmar que cada cambio se ve de inmediato en la lista, sin recargar la página.
2. Buscar un producto por nombre.

## Toma de pedidos (`/pedidos/nuevo`)
3. Un pedido de **salón**: agregar productos, confirmar mesa, enviarlo a cocina.
4. Un pedido de **llevar**: igual, sin mesa.
5. Un pedido de **delivery**: con dirección, zona y teléfono.
6. Con el pedido ya "enviado a cocina": usar **Editar pedido** para agregar un producto más y guardar con el id del usuario que autoriza. Confirmar que el total se actualiza.
7. Con otro pedido ya enviado: usar **Cancelar pedido**, escribir un motivo y el id del usuario que autoriza. Confirmar que queda "Pedido cancelado".
8. Marcar un producto agotado desde la Carta y confirmar que ya no se puede agregar a un pedido nuevo.
9. Apagar el wifi de la tablet a mitad de un envío y confirmar que, al recuperar la conexión, el pedido se envía solo (sin duplicarse).

## Qué NO está listo todavía (no es un defecto de esta etapa, es alcance futuro)
- No hay verificación real de PIN: el campo "Id del usuario encargado" acepta cualquier id sin comprobar que esa persona lo autorizó de verdad. Aceptable mientras el piloto use una sola tablet de confianza; hay que resolverlo antes de producción.
- No hay combos ni promociones con descuento automático todavía (motor de descuentos, etapa futura).
- No hay pantalla de "lista de pedidos del día" — editar/cancelar un pedido solo funciona en la misma sesión donde se creó, inmediatamente después de enviarlo.

Si algo de lo anterior falla o se ve distinto a lo esperado, es un hallazgo real — anótalo y lo vemos en la siguiente sesión.
