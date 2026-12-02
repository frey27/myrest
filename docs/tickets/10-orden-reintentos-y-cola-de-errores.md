# 10 — Orden por entidad, reintentos y cola de errores

Etapa: 0 · Épica: E1-04

## Qué construir
Los eventos de una misma entidad (por ejemplo, un pedido) se procesan en orden; tras agotar los reintentos configurados, un evento pasa a una cola de errores que dispara una alerta, sin bloquear otras entidades.

## Bloqueado por
- 09

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Eventos desordenados de una misma entidad se procesan en el orden correcto
- [x] Un receptor que siempre falla termina en la cola de errores con alerta, tras los reintentos configurados (con espera creciente) — "alerta" es la fila en `cola_errores`; la alerta real sobre su antigüedad se configura en Cloud Monitoring con el ticket 05
- [x] Un evento atascado de una entidad no bloquea el procesamiento de eventos de otras entidades
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde (https://github.com/frey27/myrest/actions/runs/46803540938 — en el primer intento rompió el build por orden de compilación entre paquetes; corregido con project references, ver nota de traspaso)
- [x] Nota de traspaso escrita
