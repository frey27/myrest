# Traspaso — Ticket 19: Categorías y productos

## Qué se construyó
Primer módulo de negocio real además de Identidad: `modules/carta`.

- `categorias.ts`: `crearCategoria`, `editarCategoria`, `desactivarCategoria`, `listarCategorias`. Sin evento propio (el catálogo de eventos solo define eventos de `producto.*`, no de categoría).
- `productos.ts`: `crearProducto`, `actualizarProducto`, `obtenerProducto`, `ProductoInvalidoError`. Cubre el campo completo de la sección 4 (`docs/referencia/03-mvp-modulos-y-reglas.md`) más las erratas de `docs/00-decisiones-que-prevalecen.md`:
  - código de producto autogenerado y secuencial por sede, vía un contador atómico (`UPDATE ... RETURNING`, sin advisory lock ni condición de carrera de leer `MAX()+1`).
  - variantes (excluyentes) y complementos divididos en acompañamientos incluidos (referencian otro producto de la misma sede) y extras con costo adicional (multi-seleccionables).
  - oferta con descuento automático (% o monto), validada en `ProductoInvalidoError` antes de tocar la base.
  - combos: `es_combo` + `combo_componentes`, cada componente es otro producto y su estación se lee de él mismo (no se duplica).
  - `producto.creado` y `producto.actualizado` publicados con exactamente los campos del catálogo de eventos (`id_producto`, `nombre`, `id_categoria`, `precio`, `afecta_igv`, `activo`, `precio_anterior?`); no se inventó ningún campo adicional en el evento aunque el modelo interno tenga más.
- `eventos.ts` + `eventos.test.ts`: fichas tipadas con `defineEvent`, pruebas de contrato con `generarPruebasDeContrato`.
- Migración `0001_categorias_y_productos.sql`: seis tablas (`categorias`, `producto_contadores`, `productos`, `producto_variantes`, `producto_acompanamientos`, `producto_extras`, `combo_componentes`), todas con RLS por `sede_id` igual que el resto del proyecto. `sede_id` NO referencia la tabla `sedes` de Identidad (regla 2 de `CLAUDE.md`: un módulo es dueño de sus tablas); Carta aprenderá qué sedes existen al recibir `local.creado` en una etapa futura, por ahora el valor se guarda tal cual.

## Hallazgo de seguridad y su arreglo
La revisión automática de seguridad detectó una referencia entre tenants (IDOR): las primeras claves foráneas (`id_categoria uuid REFERENCES categorias(id)`, y lo mismo en `producto_acompanamientos`/`combo_componentes`) solo comprobaban que la fila referenciada existiera en **alguna** sede, no en la misma. Un producto de la sede A podía terminar apuntando a una categoría o a otro producto de la sede B.

Arreglo: todas esas relaciones ahora son claves foráneas **compuestas** con `sede_id` (`UNIQUE (sede_id, id)` en `categorias` y `productos`, y `FOREIGN KEY (sede_id, x) REFERENCES tabla (sede_id, id)` en cada referencia). Postgres rechaza la fila con SQLSTATE `23503` si la sede no coincide; `productos.ts` traduce ese código a `ProductoInvalidoError` para no filtrar el error crudo del driver. Se agregaron tres pruebas (RED antes del arreglo, confirmado contra la FK de una sola columna; GREEN después): categoría de otra sede, acompañamiento de otra sede, componente de combo de otra sede.

Una segunda revisión, sobre el commit de esa corrección, encontró una carrera (lost update) en `actualizarProducto`: el patrón SELECT-luego-UPDATE leía el producto, calculaba los campos finales en JavaScript y recién entonces escribía — dos ediciones concurrentes sobre campos distintos del mismo producto podían leer ambas el estado anterior a la otra y la que confirmara después sobrescribía a la primera con su propia instantánea desactualizada. Corregido agregando `FOR UPDATE` al SELECT (mismo patrón que el contador de intentos de PIN del ticket 17): serializa las ediciones por fila dentro de la transacción de `withSede`. Se agregó una prueba con dos `actualizarProducto` concurrentes sobre campos distintos (`Promise.all`) que confirma que ambos cambios sobreviven; nota de honestidad: esta prueba no reprodujo la carrera de forma determinística contra el código sin el arreglo (las carreras de interleaving son difíciles de forzar sin control manual de transacciones) — el arreglo se aplicó por el razonamiento del hallazgo, no porque la prueba lo haya demostrado en RED.

## Decisiones de alcance (no inventado, deliberado)
- El campo `estado` de `productos` solo acepta `'activo'` y `'oculto'` en este ticket. El valor `'agotado'` (con hora de reposición opcional) es del ticket 20 — se agregará ahí con su propia migración, para no adelantar trabajo de un ticket que todavía no empieza.
- El descuento de "en oferta" se guarda y se valida (porcentaje 1–100, o monto > 0) pero **no se aplica** a ningún cálculo de precio todavía: la erratas de `00-decisiones-que-prevalecen.md` dice que se evalúa junto con el motor de descuentos de Pedidos (sección 5) — eso es del ticket 24 en adelante.
- No se agregó ningún evento de categoría: el catálogo (`docs/referencia/04-catalogo-de-eventos.md`) no define uno.

## Pendiente, fuera del alcance medible de este ticket
- Igual que en los tickets 14/16/17/18: no hay verificación de que quien llama a `crearProducto`/`actualizarProducto`/`crearCategoria` tenga permiso de administrador — mismo patrón sin resolver en todo el proyecto, mismo bootstrap de autorización por decidir más adelante.
- Siguiente paso sugerido: ticket 20 (marcar agotado y reponer), que ya puede apoyarse en el `estado` y la estructura de `productos` construida aquí.
