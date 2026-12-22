# 27 — Estados del pedido: listo, entregado y cerrado

Etapa: 1 · Épica: E4-05

## Qué construir
Pedidos pasa a Listo al recibir todos los `item_cocina.listo` de sus líneas, a Entregado al confirmarse la entrega, y a Cerrado cuando está entregado y pagado. Publica `pedido.listo`, `pedido.entregado` y `pedido.cerrado`.

## Bloqueado por
- 24
- Cocina (E6-04), aún no construida — ver `docs/referencia/07-tickets-originales.md`

## Estado
blocked

## Criterios de aceptación
- [ ] Un pedido con un pago por confirmar no se cierra aunque esté entregado
- [ ] Recibir el mismo `item_cocina.listo` dos veces no adelanta el estado dos veces ni rompe el pedido
- [ ] Los eventos de las distintas estaciones pueden llegar en cualquier orden y el resultado final es el mismo
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
