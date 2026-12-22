# Traspaso — Ticket 26: Cancelar pedido con PIN

## Qué se construyó
`cancelarPedido(pool, { sedeId, pedidoId, motivo, idUsuario, autorizadoPorEncargado? })` en `modules/pedidos/src/pedidos.ts`.

- `motivo` siempre obligatorio (se rechaza vacío) y queda guardado en `pedidos.motivo_cancelacion` además de en el evento.
- `estado` suma `'cancelado'` (migración `0004_cancelar_pedido.sql`). Cancelar un pedido ya `'cancelado'` se rechaza.
- **Antes de llegar a cocina (`estado = 'borrador'`)**: cualquiera cancela con su propio `idUsuario`, sin `autorizadoPorEncargado`.
- **Ya enviado a cocina (`estado = 'enviado'`)**: se exige `autorizadoPorEncargado` (el id del encargado que ya verificó su PIN fuera de este módulo — mismo diseño y misma salvedad del ticket 25: Pedidos no reimplementa la verificación de PIN de Identidad, y no hay forma de comprobar aquí que ese id es realmente quien afirma ser sin la infraestructura real de sesiones).
- `autorizado_por` del evento es `autorizadoPorEncargado` si vino, si no `idUsuario` — siempre hay alguien responsable, tal como exige la regla 3 de `CLAUDE.md`.
- Publica `pedido.cancelado` con exactamente los campos del catálogo (`id_pedido`, `motivo`, `autorizado_por`), validado con `.parse()` antes de publicar.

## "Un pedido cancelado no se puede cerrar ni cobrar"
Ni "cerrar" ni "cobrar" existen todavía como operaciones en este código (dependen de Pagos y de un ticket de cierre que no se han construido), así que no hay nada que probar directamente para ese criterio. Se probó en su lugar con las operaciones que sí existen hoy: `confirmarPedido`, `agregarItem` y `modificarPedido` ya exigían cada una un `estado` de origen específico (`'borrador'` las dos primeras, `'enviado'` la tercera) — ninguna acepta `'cancelado'`, así que las tres ya rechazaban correctamente sin ningún cambio de código. La prueba de este ticket lo confirma para `confirmarPedido`; el mismo razonamiento aplica a `agregarItem` y `modificarPedido` por construcción. Cuando se construyan "cerrar" y "cobrar", deberán seguir la misma disciplina (exigir su propio estado de origen, nunca `'cancelado'`).

## Hallazgos de seguridad sobre el commit
La revisión automática encontró 2 hallazgos:

- **[Medio, documentado, no corregido] Autorización no verificable**: mismo hallazgo que el ticket 25 (`autorizadoPorEncargado` es un id que cualquiera puede pasar, sin prueba verificable de PIN). Misma razón para no corregirlo aquí tampoco: no hay un camino puntual y siempre-falso que cerrar sin la infraestructura real de Identidad, y fallar siempre anularía el valor del ticket. Ver el traspaso del ticket 25 para la explicación completa.
- **[Medio, corregido] Vacío de auditoría / repudiación**: `actor` del evento usaba `autorizadoPorEncargado ?? idUsuario`, descartando a quien pidió la cancelación cuando otro (el encargado) la autorizó — un mozo que pide cancelar y un encargado que autoriza con su PIN son personas distintas, y la versión anterior solo dejaba un rastro del segundo. Corregido: `actor` ahora es siempre `idUsuario` (quien pidió la acción); `autorizado_por` en el contenido del evento sigue siendo el encargado cuando aplica, o el propio `idUsuario` si no hizo falta autorización (antes de cocina). El registro durable del evento (append-only desde el ticket 11) conserva ambas identidades sin necesidad de columnas nuevas en la fila mutable de `pedidos`.

## Pendiente
- Siguiente paso sugerido: ticket 27 (bloqueado por Cocina, no construible todavía) o ticket 28 (venta forzada, depende solo de 23).
