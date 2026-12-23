# 39 — Devolución de ítem desde despacho

Etapa: 2 · Épica: E6-05

## Qué construir
Despacho puede devolver un ítem a su estación de origen, con un motivo (catálogo editable de motivos de incidencia). Publica `item_cocina.devuelto`, con el ítem vuelto a un estado anterior a "listo" en Cocina.

La reacción de Pedidos a este evento (un pedido ya dado por "listo" vuelve a no-listo) es del ticket 27 (E4-05), que ya lo lista como criterio propio — no se repite aquí.

## Bloqueado por
- 38

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Despacho devuelve un ítem a su estación con un motivo del catálogo de incidencias
- [ ] El ítem devuelto deja de contar como "listo" en la pantalla de su estación
- [ ] La devolución queda registrada con responsable y hora
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
