# 10 — Orden por entidad, reintentos y cola de errores

Etapa: 0 · Épica: E1-04

## Qué construir
Los eventos de una misma entidad (por ejemplo, un pedido) se procesan en orden; tras agotar los reintentos configurados, un evento pasa a una cola de errores que dispara una alerta, sin bloquear otras entidades.

## Bloqueado por
- 09

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Eventos desordenados de una misma entidad se procesan en el orden correcto
- [ ] Un receptor que siempre falla termina en la cola de errores con alerta, tras los reintentos configurados (con espera creciente)
- [ ] Un evento atascado de una entidad no bloquea el procesamiento de eventos de otras entidades
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
