# Traspaso — Ticket 39: devolución de ítem desde despacho

## Qué se construyó
- Catálogo editable de motivos de incidencia (`motivos_incidencia`, `crearMotivoIncidencia`/`listarMotivosIncidencia`/`obtenerMotivoIncidencia` en `modules/cocina/src/motivos.ts`), por sede.
- `devolverItem(pool, {sedeId, idItem, idMotivo, idUsuario})`: exige que el ítem esté "listo"; lo vuelve a "nuevo" (limpia `tomado_por`/`tomado_en`/`listo_por`/`listo_en` — se rehace desde cero, no sigue atribuido a quien lo preparó la primera vez). Publica `item_cocina.devuelto` con `{id_item, id_pedido, motivo, devuelto_por}` (el texto del motivo, no solo su id, para que quien consuma el evento no necesite volver a consultar el catálogo — regla de contratos del proyecto).
- `GET /cocina/motivos` y `POST /cocina/items/:id/devolver` en `apps/api`, con el mismo permiso `preparar_cocina` del ticket 38.
- En `apps/web`, un selector de motivo + botón "Devolver" en los ítems "listo" de la pantalla de cada estación.

## Decisión de diseño: sin PIN de encargado
`docs/00-decisiones-que-prevalecen.md` lista "devoluciones" entre las acciones con PIN del encargado, pero esa lista agrupa acciones financieras/administrativas (anular comprobante, descuentos manuales, cancelar con pedido en cocina) — una devolución de ítem desde despacho (plato mal hecho, se rehace) es una operación de piso, frecuente, y la épica E6-05 (la fuente más específica para este ticket) no menciona PIN en absoluto. Se implementó sin PIN, solo con el permiso `preparar_cocina` ya existente. **Ambigüedad real, no resuelta con el dueño todavía** — si "devoluciones" del catálogo de PIN sí se refería a esto, agregar el PIN es un cambio pequeño (mismo patrón del ticket 38).

## Pendiente
- No hay pantalla para que el dueño administre el catálogo de motivos (crear/desactivar) — hoy solo sembrado a mano, mismo patrón que estaciones/rutas.
