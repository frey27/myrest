# 06 — Entorno local de desarrollo

Etapa: 0 · Épica: E0-06

## Qué construir
Un solo comando que levanta Postgres y el emulador de Pub/Sub con datos de ejemplo de dos sedes, listo para correr las pruebas.

## Bloqueado por
- 03

## Estado
ready-for-agent

## Criterios de aceptación
- [x] El comando corre desde cero en una máquina limpia (`docker compose down -v && npm run dev:up`, verificado dos veces)
- [x] Aplica migraciones y carga datos de prueba de al menos 2 sedes
- [x] Las pruebas pasan contra ese entorno (`PGHOST=localhost PGPORT=5433 PGDATABASE=myrest_dev npm run test --workspace=@myrest/db`)
- [x] Verificado de punta a punta a mano dos veces (ver nota de traspaso); no se automatizó como prueba de CI porque es una comodidad de desarrollo local, no lógica de negocio, y CI (ticket 04) ya prueba lo mismo por su propio camino (servicio de Postgres del workflow)
- [ ] CI en verde (no aplica directamente: este comando es para la máquina del desarrollador, CI usa su propio servicio de Postgres desde el ticket 04)
- [x] Nota de traspaso escrita
