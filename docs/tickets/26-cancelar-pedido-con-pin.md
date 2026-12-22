# 26 — Cancelar pedido con PIN

Etapa: 1 · Épica: E4-04

## Qué construir
Cancelar un pedido pide motivo siempre, y PIN del encargado si el pedido ya estaba en cocina. Publica `pedido.cancelado`.

## Bloqueado por
- 24

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Sin PIN no se puede cancelar un pedido que ya pasó a cocina
- [ ] El motivo de cancelación es obligatorio y queda registrado
- [ ] Un pedido cancelado no se puede cerrar ni cobrar
- [ ] Antes de llegar a cocina, cancelar no exige PIN
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
