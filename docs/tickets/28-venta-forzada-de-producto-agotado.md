# 28 — Venta forzada de producto agotado

Etapa: 1 · Épica: E4-06

## Qué construir
Con PIN del encargado se agrega a un pedido un producto marcado agotado; queda registrado como venta forzada. Publica `venta_forzada.registrada`.

## Bloqueado por
- 23

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Sin PIN, un producto agotado se sigue rechazando (con el flujo real de Pedidos, no un doble)
- [ ] Con PIN de encargado, el producto agotado se agrega y el pedido queda marcado como venta forzada
- [ ] Se publica `venta_forzada.registrada` con el responsable y el producto
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
