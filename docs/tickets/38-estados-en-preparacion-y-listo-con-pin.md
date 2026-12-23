# 38 — Estados en preparación y listo con PIN

Etapa: 2 · Épica: E6-04

## Qué construir
El cocinero toma un ítem (pasa a "en preparación") y lo marca "listo" con su PIN; queda registrado quién y cuándo. Publica `item_cocina.en_preparacion` e `item_cocina.listo`.

**Cierra un pendiente ya documentado**: `iniciarSesionConPin` existe en `modules/identidad` desde el ticket 17, pero ninguna ruta de `apps/api` lo expone todavía (`docs/bitacora.md`, pendientes conocidos). Este ticket agrega esa ruta por primera vez — la necesita de verdad, no es trabajo adelantado.

## Bloqueado por
- 37

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Tomar un ítem lo pasa a "en preparación" y registra quién y cuándo
- [ ] Marcarlo "listo" exige PIN verificado contra `iniciarSesionConPin`; sin PIN correcto, el estado no cambia
- [ ] El tiempo de preparación (de "en preparación" a "listo") queda guardado y correcto
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
