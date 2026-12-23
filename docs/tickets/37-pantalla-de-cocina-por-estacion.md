# 37 — Pantalla de cocina por estación

Etapa: 2 · Épica: E6-03

## Qué construir
Pantalla en `apps/web` por estación: tarjetas por pedido con sus ítems de esa estación, tiempo transcurrido y color (verde/amarillo/rojo, umbrales configurables por estación — el ticket 35 ya deja estaciones editables). Sonido al llegar un ítem nuevo. Reconexión recupera el estado actual por API (no depende de lo que se perdió por WebSocket) — usa `apps/realtime` (E1-06, ya existe) para los avisos en vivo y una ruta `GET` nueva en `apps/api` para el estado inicial/reconexión.

## Bloqueado por
- 36

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Cada estación ve solo sus ítems nuevos, con sonido al llegar uno
- [ ] Color según tiempo transcurrido, con umbrales editables por estación
- [ ] Reconexión simulada recupera el estado correcto desde la API, sin depender de los avisos perdidos
- [ ] Prueba e2e: confirmar un pedido en caja (ya construido, ticket 29) y ver el ítem en la pantalla de la estación correcta
- [ ] Una pantalla de la sede A no recibe avisos de la sede B
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
