# 35 — Estaciones y tabla de ruteo

Etapa: 2 · Épica: E6-01

## Qué construir
Nuevo módulo `modules/cocina`. Estaciones por sede (nombre, orden, si es de despacho, si es "no productiva" — ej. panel de atención de mozos). Tabla de ruteo editable: resuelve a qué estación va una línea por **producto**, por **categoría**, por **acompañamiento** (independiente de su producto principal) y por **canal** — la regla más específica gana; sin ninguna regla, va a una estación por defecto configurable. Publica `ruta_cocina.actualizada`.

Diseño de la tabla de ruteo (decisión del dueño, 2026-12-22, `docs/00-decisiones-que-prevalecen.md` y `docs/referencia/03-mvp-modulos-y-reglas.md` sección 7): nunca una regla fija en código ni "el acompañamiento sigue siempre al principal" — eso es solo el valor por defecto si no hay una regla más específica. Ejemplos reales que las pruebas deben cubrir: pollo → horno, su papa (acompañamiento) → zona de freidoras; ensalada → cocina en salón, despacho para llevar/delivery.

**Nota de arquitectura**: `modules/carta/productos` ya tiene un campo `estacion` por producto (del ticket 19, anterior a esta decisión) — no lo usa este módulo. Cocina mantiene su propia tabla de ruteo, independiente; el campo de Carta queda sin usar desde Cocina (limpieza futura, no bloquea esto).

## Bloqueado por
- Ninguno (Carta — E3-01 — ya existe)

## Estado
hecho

## Criterios de aceptación
- [x] Se crean y editan estaciones por sede (nombre, orden, despacho sí/no, productiva sí/no)
- [x] La tabla de ruteo resuelve (producto, categoría, acompañamiento vs. principal, canal) → estación; la regla más específica gana sobre una más genérica
- [x] Una línea sin ninguna regla aplicable va a la estación por defecto de la sede
- [x] Cambiar una ruta publica `ruta_cocina.actualizada` y no altera ítems ya creados en estaciones (eso lo prueba el ticket 36, que los crea)
- [x] Pruebas escritas desde estos criterios, incluyendo los ejemplos reales del piloto (pollo/papa, ensalada por canal)
- [x] CI en verde
- [x] Nota de traspaso escrita
