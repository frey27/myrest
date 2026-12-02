# 11 — Registro de eventos (bitácora inmutable)

Etapa: 0 · Épica: E1-05

## Qué construir
La misma tabla donde vive el outbox de eventos queda disponible como bitácora consultable por pedido, sede y fecha, sin duplicar escrituras.

## Bloqueado por
- 08

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Un evento guardado se puede consultar por pedido (entidad), por sede y por fecha
- [x] El rol de aplicación tiene `UPDATE` y `DELETE` denegados sobre la tabla de eventos a nivel de base de datos, no solo por convención de código (ya venía del ticket 08: solo `GRANT INSERT`)
- [x] Un intento de modificar o borrar un evento guardado falla
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde (https://github.com/frey27/myrest/actions/runs/46804174842)
- [x] Nota de traspaso escrita
