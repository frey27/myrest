# 40 — Cocina: reacción a modificaciones y cancelaciones

Etapa: 2 · Épica: E6-06

## Qué construir
Al recibir `pedido.modificado` o `pedido.cancelado`, los ítems de cocina correspondientes se actualizan o se retiran. Un ítem ya marcado "listo" cuando llega una modificación/cancelación queda marcado como tal (resaltado), no se borra en silencio. Cancelar un pedido a medias retira sus ítems sin que vuelvan a sonar.

## Bloqueado por
- 36

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] `pedido.modificado` agrega/quita/cambia los ítems de cocina según los cambios, resolviendo la estación de cualquier línea nueva con la tabla de ruteo
- [ ] `pedido.cancelado` retira todos los ítems del pedido sin sonar de nuevo
- [ ] Un ítem ya "listo" al recibir una modificación/cancelación queda marcado como modificado/retirado, visible para la estación, no borrado en silencio
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
