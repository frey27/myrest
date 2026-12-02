# 02 — Prueba automática de arquitectura

Etapa: 0 · Épica: E0-02

## Qué construir
Una prueba que falla el build si un módulo importa código interno de otro, lee tablas de otro esquema, salta su contrato público o crea una dependencia circular.

## Bloqueado por
- 01

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Un caso de ejemplo con importación prohibida entre módulos hace fallar la prueba; el caso corregido pasa
- [x] También falla ante un import que rodea el contrato público para tocar un detalle interno de otro módulo (la zona prohibida es el `src` completo del módulo ajeno, no solo su índice)
- [x] También falla ante una dependencia circular entre módulos
- [x] Pruebas escritas desde estos criterios
- [ ] CI en verde (pendiente: la pipeline la crea el ticket 04; por ahora `build`/`lint`/`test` quedan verdes en local)
- [x] Nota de traspaso escrita
