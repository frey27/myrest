# 02 — Prueba automática de arquitectura

Etapa: 0 · Épica: E0-02

## Qué construir
Una prueba que falla el build si un módulo importa código interno de otro, lee tablas de otro esquema, salta su contrato público o crea una dependencia circular.

## Bloqueado por
- 01

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un caso de ejemplo con importación prohibida entre módulos hace fallar la prueba; el caso corregido pasa
- [ ] También falla ante un import que rodea el contrato público para tocar un detalle interno de otro módulo
- [ ] También falla ante una dependencia circular entre módulos
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
