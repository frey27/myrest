# 25 — Modificar un pedido confirmado

Etapa: 1 · Épica: E4-03

## Qué construir
Agregar, quitar o cambiar ítems de un pedido ya enviado a cocina; exige autorización del encargado (verificada por PIN fuera de este módulo — Pedidos no reimplementa la verificación de Identidad, regla 2 de `CLAUDE.md`). Nada se borra: cada edición marca las líneas anteriores como no vigentes y agrega las nuevas con una versión superior, conservando el historial completo. Publica `pedido.modificado` con exactamente los campos del catálogo de eventos (`id_pedido`, `cambios[]`, `total_nuevo`, `autorizado_por?`).

Simplificación deliberada, documentada en el traspaso: "ya está en preparación" se trata como "ya fue enviado a cocina" (`estado = 'enviado'`), porque Pedidos todavía no tiene un estado más fino (eso depende de Cocina, épica E6, que no existe). Antes de confirmar, un pedido se sigue editando libremente con `agregarItem` (ticket 23), que no exige PIN.

## Bloqueado por
- 24

## Estado
hecho

## Criterios de aceptación
- [x] Sin autorización del encargado no se puede modificar un pedido ya enviado a cocina
- [x] El total se recalcula correctamente después de la edición
- [x] La edición no borra las líneas anteriores; queda una nueva versión y el historial se conserva
- [x] `pedido.modificado` indica qué cambió (`cambios[]`) y el nuevo total
- [x] Antes de llegar a cocina, la edición se permite libremente sin autorización (vía `agregarItem`, ticket 23)
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
