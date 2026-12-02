# 11 — Registro de eventos (bitácora inmutable)

Etapa: 0 · Épica: E1-05

## Qué construir
La misma tabla donde vive el outbox de eventos queda disponible como bitácora consultable por pedido, sede y fecha, sin duplicar escrituras.

## Bloqueado por
- 08

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un evento guardado se puede consultar por pedido, por sede y por fecha
- [ ] El rol de aplicación tiene `UPDATE` y `DELETE` denegados sobre la tabla de eventos a nivel de base de datos, no solo por convención de código
- [ ] Un intento de modificar o borrar un evento guardado falla
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
