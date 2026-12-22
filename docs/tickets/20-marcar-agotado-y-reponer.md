# 20 — Marcar agotado y reponer

Etapa: 1 · Épica: E3-02

## Qué construir
El encargado marca un producto como agotado, con hora de reposición opcional, y lo repone (a mano o automáticamente al llegar la hora programada). Publica `producto.agotado` y `producto.repuesto`.

## Bloqueado por
- 19

## Estado
hecho

## Criterios de aceptación
- [x] Un producto agotado no se puede agregar a un pedido (se confirma con un doble de Pedidos; la prueba con el flujo real de venta forzada va en el ticket 28)
- [x] La hora de reposición es opcional; sin ella el producto queda agotado hasta reponerlo a mano
- [x] Reponer un producto antes de su hora programada lo reactiva de inmediato
- [x] Se publican `producto.agotado` y `producto.repuesto` con el responsable y la hora
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
