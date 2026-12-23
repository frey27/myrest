# Traspaso — Ticket 35: estaciones y tabla de ruteo

## Qué se construyó
Nuevo módulo `modules/cocina` (reemplaza el placeholder de ticket 01):
- `estaciones.ts`: CRUD de estaciones por sede (nombre, orden, despacho sí/no, productiva sí/no, una marcada `esDefault`, umbrales de color configurables por estación).
- `ruteo.ts`: tabla de ruteo. Cada regla (`rutas_cocina`) puede dejar `id_producto`, `id_categoria`, `tipo_linea` (`principal`/`acompanamiento`) y `canal` en NULL — un campo en NULL de la regla aplica sin importar el valor de la línea. `resolverEstacion` filtra las reglas activas que coinciden y elige la que tiene **menos** campos en NULL (la más específica); sin ninguna coincidencia, usa la estación por defecto de la sede.
- `eventos.ts`: `ruta_cocina.actualizada`, ampliado frente al catálogo original (que solo tenía `id_producto`/`id_estacion`/`activa`) para incluir `id_categoria`/`tipo_linea`/`canal` — necesario para la regla real que pidió el dueño el 2026-12-22. Catálogo actualizado.

## Decisión de diseño documentada, no una pregunta de negocio
El campo `estacion` que `modules/carta/productos` ya tenía (ticket 19, previo a la decisión del dueño) no se usa desde Cocina — la fuente de verdad de a qué estación va cada línea es esta tabla de ruteo nueva, independiente y editable, no un campo fijo por producto. El campo de Carta queda sin tocar (no se borra: podría servir de sugerencia por defecto al crear un producto más adelante), pero es importante que quien construya la pantalla de Carta no asuma que ese campo todavía decide el ruteo real.

## Decisiones de alcance, no inventado
- No se construyó la pantalla de configuración de estaciones/ruteo que `docs/referencia/03-mvp-modulos-y-reglas.md` lista como "pantalla mínima" — este ticket es la base (módulo + eventos); la pantalla no bloquea el resto de la Etapa 2 (los tickets 36-38 son el flujo de caja→cocina→listo, más urgente para el MVP) y se puede configurar por ahora con llamadas directas o un script de semilla, igual que Carta hizo con su CSV antes de tener pantalla propia.
- El algoritmo de especificidad es simple y determinista (cuenta campos no-NULL); no hay empate posible entre dos reglas igual de específicas para la misma línea en los escenarios probados, pero si llegara a pasar en producción (dos reglas con la misma especificidad aplicando a la vez), gana la primera que `Array.reduce` encuentre — no se construyó una prioridad explícita porque ningún criterio la pidió.

## Pendiente
- Pantalla de configuración de estaciones y ruteo.
- Decidir si el campo `estacion` de `modules/carta/productos` se elimina o se reaprovecha como sugerencia por defecto (limpieza, no urgente).
