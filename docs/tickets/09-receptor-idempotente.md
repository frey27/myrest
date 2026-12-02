# 09 — Receptor idempotente

Etapa: 0 · Épica: E1-03

## Qué construir
Un ayudante compartido que registra los `id_evento` ya procesados por cada consumidor y descarta repetidos.

## Bloqueado por
- 08

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Entregar el mismo evento diez veces a un consumidor deja el mismo estado final que entregarlo una vez
- [ ] El registro de "ya procesado" y el efecto de negocio se guardan en la misma transacción cuando comparten base de datos
- [ ] Todo receptor nuevo usa este ayudante, no implementa su propia deduplicación
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
