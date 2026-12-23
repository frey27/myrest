# 33 — Correcciones de auditoría de cierre de Etapa 1

Etapa: 1 · Hallazgos de `/review-stage 1` (no está en `docs/referencia/07-tickets-originales.md`)

## Qué construir
Cuatro hallazgos de los 4 auditores de cierre de etapa, confirmados por al menos uno y hasta tres de forma independiente:

1. **[Crítico] Eventos de Carta sin usuario responsable real.** `producto.creado`, `producto.actualizado`, `producto.agotado` y `producto.repuesto` publican `actor: 'sistema-carta'` fijo en código, aunque el usuario real está disponible en `apps/api` (mismo bug que el ticket 30 ya corrigió en Pedidos, nunca replicado en Carta). Viola la regla 3 de `CLAUDE.md`.
2. **[Alto] `producto.actualizado` no registra el IGV anterior.** Solo incluye `precio_anterior` cuando cambia el precio; el criterio del ticket 19 pide también el valor anterior cuando cambia `afectaIgv`.
3. **[Alto] `pedido.creado` nunca valida su `contenido` con zod antes de publicarse** — a diferencia de los otros 4 eventos de Pedidos (`pedido.confirmado`, `pedido.modificado`, `pedido.cancelado`, `venta_forzada.registrada`), que sí llaman `.parse()`.
4. **[Medio] Una violación del `CHECK` de precio/cantidad en Postgres nunca se traduce a un error de dominio** — a diferencia de la violación de llave foránea (`esViolacionDeClaveForanea`), cae sin traducir y terminaría como un 500 crudo si `apps/api` llega a dejar pasar un valor inválido.

## Bloqueado por
- Ninguno

## Estado
hecho

## Criterios de aceptación
- [x] `producto.creado`/`producto.actualizado`/`producto.agotado`/`producto.repuesto` publican `actor` con el `idUsuario` real de quien hizo la acción, nunca un valor genérico
- [x] Cambiar el IGV de un producto publica `producto.actualizado` con `afecta_igv_anterior`
- [x] `pedido.creado` valida su `contenido` con `.parse()` antes de publicarse
- [x] Un precio negativo o una cantidad ≤ 0 se rechazan con un error de dominio (400), nunca un 500 crudo
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
