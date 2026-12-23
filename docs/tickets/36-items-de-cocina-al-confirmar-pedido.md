# 36 — Ítems de cocina al confirmar un pedido

Etapa: 2 · Épica: E6-02

## Qué construir
Al recibir `pedido.confirmado`, Cocina crea un ítem por línea en la estación que le toca (tabla de ruteo del ticket 35), consumiendo el mismo canal del pedido. Un combo se divide: un ítem por cada componente, cada uno resolviendo su propia estación. Recibir el mismo evento dos veces no duplica ítems (idempotente, mismo patrón que `espejoProductos` de Pedidos — `@myrest/idempotency`).

**Decisión de diseño (no es pregunta de negocio, es contrato técnico entre módulos)**: ni `pedido.confirmado` ni el espejo de productos de ningún módulo llevan hoy la estructura de un combo (sus componentes) — solo `modules/carta` la conoce, en su propia base de datos, y los módulos no se consultan entre sí (regla 2 de `CLAUDE.md`). Para que Cocina pueda dividir un combo sin inventar un acceso directo a Carta, este ticket agrega `es_combo` y `componentes: [{ id_producto, cantidad }]` (ambos opcionales) al `contenido` de `producto.creado` y `producto.actualizado` (`modules/carta/src/eventos.ts`) — Carta ya tiene este dato, solo falta publicarlo. Cocina construye su propio espejo de productos (igual que `espejoProductos` de Pedidos) para conocer qué productos son combos y de qué componentes. Este cambio de contrato es aditivo (campos opcionales nuevos); no rompe a Pedidos ni a ningún consumidor existente.

## Bloqueado por
- 35

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] `producto.creado`/`producto.actualizado` incluyen `es_combo`/`componentes` cuando corresponde
- [ ] Cocina mantiene su propio espejo de productos (incluye combos y sus componentes) a partir de esos eventos
- [ ] Al recibir `pedido.confirmado`, se crea un ítem de cocina por línea no-combo, resolviendo su estación con la tabla de ruteo
- [ ] Un combo se divide en un ítem por componente, cada uno con su propia estación resuelta
- [ ] Recibir el mismo `pedido.confirmado` dos veces no duplica ítems
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
