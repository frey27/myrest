# Traspaso — Ticket 24: Confirmar pedido y enviarlo a cocina

## Qué se construyó
- `confirmarPedido(pool, { sedeId, id, motivo })` en `modules/pedidos/src/pedidos.ts`: calcula `subtotal` (suma de `precio × cantidad` de las líneas reales), `descuento` (siempre 0, ver más abajo) y `total` **en el servidor**, sobre las líneas guardadas por `agregarItem` — la función no acepta ningún total desde quien llama, así que no hay nada que "ignorar": estructuralmente no puede inventarse un total distinto al real.
- `pedido.confirmado` se publica con exactamente los campos del catálogo de eventos: `id_pedido`, `items[]` (`id_producto`, `nombre`, `cantidad`, `precio_unitario`, `notas?`), `subtotal`, `descuento`, `total`.
- `motivo: 'ordenar' | 'pagar' | 'manual'`: `confirmarPedido` lee el parámetro propio de Pedidos "cuándo pasa a cocina" (`modules/pedidos/src/parametros.ts`, tabla `pedidos_parametros`, por defecto `'al_ordenar'`) y rechaza con `PedidoInvalidoError` si `motivo` no coincide con lo configurado. Así el criterio "el pedido pasa a cocina según el parámetro configurado" queda realmente probado: quien confirma debe decir *por qué* confirma, y solo procede si es el motivo que la sede configuró.
- El pedido pasa de `'borrador'` a `'enviado'` (el `CHECK` de `estado` se amplía en la migración `0002_confirmar_pedido.sql`, mismo patrón incremental que `'agotado'` en los tickets 19/20); confirmar dos veces el mismo pedido se rechaza.
- `subtotal`/`descuento`/`total` quedan guardados también en la fila del pedido (no solo en el evento), para que `obtenerPedido` y tickets futuros (25, 26) puedan leerlos sin recalcular.

## Decisión de alcance importante, no inventado: el motor de descuentos no existe
`descuento` siempre es `0`. La sección 5 (regla 5) describe un motor de reglas completo (producto, categoría, monto, día, hora, cliente, canal, con modo de acumulación: el mejor solo / sumar / en cascada) — eso es trabajo real y sustancial, sin ticket propio todavía en la lista de Etapa 1. Calcular "el total se calcula en el servidor" no exige que el motor de descuentos exista; exige que el servidor sea la única fuente del cálculo, lo cual se cumple con descuento = 0 igual que con cualquier descuento real. Si el piloto necesita descuentos ya, hace falta un ticket aparte.

## Hallazgos de seguridad y su arreglo
La revisión automática sobre el commit encontró 4 hallazgos; 3 reales, corregidos:

- **[Alto, corregido] `agregarItem` no comprobaba el estado del pedido**: se podía seguir agregando ítems a un pedido ya `'enviado'` a cocina, por fuera del flujo controlado de modificación (ticket 25, que exige PIN si ya está en preparación). Corregido: `agregarItem` ahora exige `estado = 'borrador'` (mismo `SELECT ... FOR UPDATE` que ya usaba `confirmarPedido`), igual que confirmar dos veces ya se rechazaba.
- **[Medio, corregido] Bypass del motivo de pago**: `motivo` es un dato que manda quien llama, no una prueba de que un pago ocurrió de verdad — con el parámetro en `'al_pagar'`, cualquiera podía simplemente afirmar `motivo: 'pagar'` sin que existiera ningún pago real que verificar (el módulo de Pagos no existe). Corregido: si el parámetro configurado es `'al_pagar'`, `confirmarPedido` rechaza siempre, sea cual sea el motivo recibido, con un mensaje que dice por qué (falta el módulo de Pagos) en vez de fingir una verificación que no existe. De paso, el mensaje de rechazo del motivo que no corresponde dejó de repetir el valor configurado en el texto del error (information disclosure menor).
- **[Medio, corregido] Sin validación de ítems vacíos ni del contenido antes de publicar**: confirmar un pedido sin ítems no tenía sentido de negocio y no se rechazaba; el `contenido` del evento tampoco se validaba contra su propio esquema de `zod` antes de `appendToOutbox`. Corregido: `confirmarPedido` rechaza un pedido sin ítems, y arma `contenido` con `contenidoPedidoConfirmado.parse(...)` (primera vez que un módulo de este proyecto valida su propio evento contra el esquema antes de publicarlo — vale la pena retomar el mismo hábito en los eventos ya existentes de Identidad y Carta en una pasada aparte, no se tocaron aquí).
- **[Medio, documentado, no corregido] Falta de verificación de permiso** en `confirmarPedido`/`establecerCuandoPasaACocina` — mismo patrón sin resolver que todos los tickets de negocio anteriores.

Tres pruebas nuevas cubren los hallazgos corregidos.

## Pregunta abierta, sin resolver (afecta a Cocina más adelante)
Antes de implementar se encontró una inconsistencia real entre la especificación original del ticket (heredada de la épica E4-02 y de las secciones 4/7 de `docs/referencia/03-mvp-modulos-y-reglas.md`, que piden que un combo se descomponga por estación "dentro del mismo evento" / "al enviarse a cocina") y el catálogo de eventos (`docs/referencia/04-catalogo-de-eventos.md`), que:
- no incluye `estación` en ninguna línea de `pedido.confirmado`, y
- no publica en ningún evento la estructura interna de un combo (`combo_componentes` es una tabla interna de Carta, construida en el ticket 19, nunca expuesta).

Ni Pedidos ni Cocina pueden conocer los componentes de un combo sin una consulta cruzada entre módulos, prohibida por la regla 2 de `CLAUDE.md`. Se corrigió el propio ticket 24 (ver su archivo) para pedir solo lo que el catálogo documenta, y se dejó la pregunta explícita para el dueño: ¿se amplía el contenido de algún evento para llevar la estructura del combo, o se resuelve de otra forma? Esto bloqueará al ticket de Cocina que reciba `pedido.confirmado` y tenga que repartir por estación (épica E6, todavía no iniciada) si no se resuelve antes.

**Resuelto en parte (2026-12-22):** el dueño confirmó que el ruteo a estación es totalmente paramétrico (tabla de ruteo editable por producto/categoría/acompañamiento/canal, nunca una regla fija) — ver `docs/00-decisiones-que-prevalecen.md` y `docs/referencia/03-mvp-modulos-y-reglas.md` sección 7. Esto confirma que Cocina (no Pedidos) debe resolver la estación de cada línea contra su propia tabla de ruteo, usando solo el `id_producto` de cada línea de `pedido.confirmado` (ya presente) — sigue sin resolverse cómo Cocina conoce la estructura de un combo para dividirlo por componente, ya que ningún evento publica eso todavía.

## Pendiente, fuera del alcance medible de este ticket
- Sin verificación de permiso de quien llama a `confirmarPedido`/`establecerCuandoPasaACocina` — mismo patrón sin resolver que todos los tickets anteriores.
- Siguiente paso sugerido: ticket 25 (modificar un pedido confirmado) o 26 (cancelar con PIN), ambos dependen de este; o 28 (venta forzada), que depende de 23.
