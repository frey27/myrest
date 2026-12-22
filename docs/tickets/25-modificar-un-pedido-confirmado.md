# 25 — Modificar un pedido confirmado

Etapa: 1 · Épica: E4-03

## Qué construir
Agregar, quitar o cambiar ítems de un pedido ya confirmado según las reglas del parámetro de edición (permitido o no, PIN requerido, motivo obligatorio, porcentaje retenido); si el pedido ya está en preparación, exige PIN del encargado. Nada se borra: cada edición crea una nueva versión de las líneas y publica `pedido.modificado` avisando a las estaciones afectadas.

## Bloqueado por
- 24

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Sin PIN no se puede quitar un ítem que ya está en preparación
- [ ] El total se recalcula correctamente después de la edición
- [ ] La edición no borra las líneas anteriores; queda una nueva versión y el historial se conserva
- [ ] `pedido.modificado` indica qué cambió y a qué estaciones afecta
- [ ] Antes de llegar a cocina, la edición se permite libremente sin PIN
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
