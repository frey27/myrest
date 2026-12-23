# Traspaso — Ticket 34: editar y cancelar un pedido, cobertura de los 3 canales

## Qué se construyó
- `POST /pedidos/:id/modificar` y `POST /pedidos/:id/cancelar` en `apps/api/src/servidor.ts`, envolviendo `modificarPedido`/`cancelarPedido` (ya existían en `modules/pedidos`, nunca se habían expuesto). Mismo patrón de manejo de errores que el resto de rutas (`codigoDeError`).
- En la pantalla de toma de pedidos (ticket 29), la vista "Pedido enviado a cocina" ahora tiene tres acciones: Editar pedido, Cancelar pedido, Nuevo pedido. Editar abre un panel mínimo para agregar más ítems al pedido ya confirmado (reutiliza la grilla de productos); cancelar pide motivo y el id del usuario encargado. No se construyó la pantalla de "lista de pedidos del día" (seguía fuera de alcance, como ya documentó el traspaso del ticket 29) — editar/cancelar actúan sobre el pedido recién creado en la misma sesión de la pantalla, que es el único lugar donde hoy se conoce su id.
- Pruebas e2e nuevas: un pedido de "llevar" completo, uno de "delivery" completo (con dirección/zona/teléfono), y una secuencia completa crear→confirmar→editar→cancelar que verifica los 4 eventos (`pedido.creado/confirmado/modificado/cancelado`) con sus deltas exactos.

## Bug real encontrado y corregido al probar a mano en el navegador
Antes de escribir ninguna prueba automatizada, se probó "Editar pedido" a mano: guardar la edición devolvía **Internal Server Error (500)** crudo. Causa: `pedido.modificado`/`pedido.cancelado` exigen que `autorizado_por` sea un UUID válido (contrato de evento, `contenidoPedidoModificado`/`contenidoPedidoCancelado`), pero no había ninguna traducción de un `ZodError` a un código de dominio — se filtraba tal cual, con el detalle interno del esquema incluido en el mensaje.

Corregido en dos partes:
1. `apps/api/src/servidor.ts`: `codigoDeError` ahora reconoce un `ZodError` (por `error.name`, sin agregar `zod` como dependencia directa de `apps/api`) y responde 400; el mensaje que ve el cliente es genérico ("datos inválidos"), no el volcado interno del esquema.
2. El campo de la pantalla se renombró de "PIN o id del encargado" a "Id del usuario encargado", porque eso es lo que el backend de verdad exige — no hay todavía ninguna verificación de PIN conectada a HTTP (`iniciarSesionConPin` existe en `modules/identidad` desde el ticket 17, pero ninguna ruta la expone). Pendiente conocido, documentado en la bitácora: en producción, esto necesita ese flujo real de PIN que resuelva primero a un id de usuario antes de llegar a este campo.

Prueba agregada en `apps/api/src/servidor.test.ts` que habría fallado con el bug (`autorizadoPor: 'no-es-un-uuid'` → se esperaba 400, se obtenía 500).

## Decisiones de alcance, no inventado
- `modificarPedido` solo soporta "agregar" ítems desde la pantalla (no "quitar" ni "cambiarCantidad", aunque el módulo ya los soporta) — es la forma más simple de demostrar "editar" sin construir una UI de edición de líneas existentes, que nadie pidió todavía.
- Sin verificación real de PIN (ver arriba) — el campo acepta cualquier UUID como si fuera la autorización del encargado, igual que el resto del sistema hasta que exista el adaptador de Identity Platform.

## Hallazgos de seguridad sobre el commit
Revisión automática tras el push, 3 hallazgos:

1. y 2. **[Alto] `autorizadoPor`/`autorizadoPorEncargado` son valores que el cliente afirma, sin ninguna verificación server-side de que de verdad representan la aprobación de un encargado.** Correcto, pero es exactamente el mismo hallazgo ya documentado en la bitácora desde el ticket 25 (`modificarPedido`) — este ticket solo lo hizo alcanzable por HTTP por primera vez, no lo introdujo. No se corrige con un permiso a medias inventado ahora (como "requerir que `request.idUsuario` tenga un permiso de encargado") porque eso añadiría un concepto de permiso nuevo sin la verificación real de PIN que de verdad cierra el hueco (`iniciarSesionConPin`, ticket 17, todavía sin ruta HTTP) — sería una sensación de seguridad falsa, no una real. Queda documentado, no inventado un cierre parcial, mismo criterio que el ticket 25 ya decidió explícitamente.
3. **[Medio] Corregido**: `modificarPedido` publicaba `pedido.modificado` con `actor: datos.autorizadoPor` — el mismo valor sin verificar que el cliente envía como "quien aprobó", en vez de `idUsuario` (la sesión real que pidió la edición). `cancelarPedido` ya separaba correctamente ambos campos desde una revisión de seguridad anterior (comentario explícito en el código); `modificarPedido` se quedó sin ese mismo arreglo. Corregido: se agregó `idUsuario` a su firma, `actor` ahora es `datos.idUsuario`, `autorizado_por` (en el contenido) sigue siendo el valor que el cliente afirma. Esto cierra la repudiación del registro de auditoría (quién hizo qué), no la autorización en sí (hallazgo 1/2, pendiente).

## Pendiente
- Verificación real de PIN del encargado antes de producción (pendiente conocido, no nuevo de este ticket; hallazgos 1/2 de la revisión de seguridad de este commit).
- Pantalla de "lista de pedidos del día" con detalle, para poder editar/cancelar un pedido fuera de la sesión en que se creó.
