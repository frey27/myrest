# 26 — Cancelar pedido con PIN

Etapa: 1 · Épica: E4-04

## Qué construir
Cancelar un pedido pide motivo siempre, y PIN del encargado si el pedido ya estaba en cocina. Publica `pedido.cancelado`.

## Bloqueado por
- 24

## Estado
hecho

## Criterios de aceptación
- [x] Sin PIN no se puede cancelar un pedido que ya pasó a cocina
- [x] El motivo de cancelación es obligatorio y queda registrado
- [x] Un pedido cancelado no se puede cerrar ni cobrar (ver traspaso: "cerrar"/"cobrar" no existen todavía como operaciones; se probó con las que sí existen)
- [x] Antes de llegar a cocina, cancelar no exige PIN
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
