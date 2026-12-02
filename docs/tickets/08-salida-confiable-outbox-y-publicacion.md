# 08 — Salida confiable (outbox) y publicación

Etapa: 0 · Épica: E1-02

## Qué construir
El evento se guarda en la misma transacción que el cambio de negocio (outbox); un trabajador lo publica en Pub/Sub y lo marca como enviado solo tras la confirmación del broker.

## Bloqueado por
- 07

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Si la transacción de negocio falla, no queda evento en el outbox
- [x] El evento se marca "publicado" solo después de recibir confirmación de Pub/Sub, nunca antes de enviarlo
- [x] Si Pub/Sub está caído o se corta la publicación, el evento queda pendiente y se publica al recuperarse, sin intervención manual
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde (https://github.com/frey27/myrest/actions/runs/46801354480)
- [x] Nota de traspaso escrita
