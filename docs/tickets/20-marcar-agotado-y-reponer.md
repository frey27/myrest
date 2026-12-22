# 20 — Marcar agotado y reponer

Etapa: 1 · Épica: E3-02

## Qué construir
El encargado marca un producto como agotado, con hora de reposición opcional, y lo repone (a mano o automáticamente al llegar la hora programada). Publica `producto.agotado` y `producto.repuesto`.

## Bloqueado por
- 19

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un producto agotado no se puede agregar a un pedido (se confirma con un doble de Pedidos; la prueba con el flujo real de venta forzada va en el ticket 28)
- [ ] La hora de reposición es opcional; sin ella el producto queda agotado hasta reponerlo a mano
- [ ] Reponer un producto antes de su hora programada lo reactiva de inmediato
- [ ] Se publican `producto.agotado` y `producto.repuesto` con el responsable y la hora
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
