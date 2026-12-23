# Traspaso — Ticket 38: estados en preparación y listo con PIN

## Qué se construyó
- `modules/cocina`: `tomarItem` (sin PIN, baja fricción: pasa de "nuevo" a "en preparación", registra quién y cuándo) y `marcarListo` (exige que el ítem esté "en preparación", calcula `minutos_preparacion` desde `tomado_en`). Publican `item_cocina.en_preparacion`/`item_cocina.listo`.
- `apps/api`: `POST /cocina/items/:id/tomar` y `POST /cocina/items/:id/listo` (este último exige el PIN en el cuerpo y la cabecera `x-terminal-id`). **Cierra un pendiente ya documentado**: `iniciarSesionConPin` existía en `modules/identidad` desde el ticket 17, pero ninguna ruta HTTP lo exponía — esta es la primera.
- `apps/web`: botones "Tomar" y "Marcar listo" (con campo de PIN) en la pantalla de cada estación.

## Decisión de diseño: el PIN re-confirma identidad, no es una autorización de encargado
El cocinero ya está identificado por la sesión (`x-usuario-id`, elegido en "quién soy"). El PIN de este ticket **no es** el mismo mecanismo que `autorizadoPor`/`autorizadoPorEncargado` en Pedidos (un encargado aprobando la acción de otra persona) — es el mecanismo de "cambio rápido de usuario con PIN" del ticket 17/E2-04 (la dependencia explícita de esta épica): confirma que quien aprieta el botón es de verdad quien la sesión dice que es, en una terminal compartida. Por eso `iniciarSesionConPin` recibe el mismo `idUsuario` de la sesión, no uno distinto.

## Decisión de diseño: identidad de terminal nueva (`x-terminal-id`)
`iniciarSesionConPin` exige un `idTerminal` autorizado (ticket 17, para que bloquear una terminal atacada no bloquee al mismo usuario en otra). No existía ningún concepto de "terminal" en `apps/web` todavía. Se agregó `obtenerTerminalId()` en `sesion.ts`: un UUID que cada tablet genera una sola vez y guarda en `localStorage` — el dueño debe autorizarlo con `autorizarTerminal` (sin pantalla propia todavía, igual que la tabla de ruteo del ticket 35) antes de que "marcar listo" funcione ahí.

## Bug real encontrado al escribir la prueba e2e
`PinIncorrectoError`/`PinBloqueadoError`/`PinFormatoInvalidoError` se lanzan sin mensaje propio (`modules/identidad`, a propósito: no filtrar por el mensaje cuál de las dos cosas falló). El cliente recibía `{error: ""}` — la pantalla no mostraba ningún error ante un PIN incorrecto, solo nada. Corregido en `apps/api`: `mensajeDeError` les da un mensaje legible para el cliente, igual que ya hace con `ZodError`.

## Hallazgo de seguridad sobre el commit, corregido
`POST /cocina/items/:id/tomar` y `.../listo` no exigían ningún permiso — a diferencia del resto de rutas que escriben (`editar_carta`, `tomar_pedido`), que sí lo hacen. Las rutas `GET` de Cocina (ticket 37) correctamente no exigen permiso (cualquiera en la sede necesita ver la pantalla para trabajar, mismo criterio ya documentado para `GET /productos`) — pero estas dos SÍ cambian estado, y se habían quedado sin el mismo candado. Corregido: nuevo permiso `preparar_cocina`, agregado al rol "cajero" sembrado (dev-seed/e2e/pruebas) y exigido con `exigirPermiso` en ambas rutas, antes de verificar el PIN.

No se agregó la restricción sugerida de "solo quien tomó el ítem puede marcarlo listo" (`AND tomado_por = $2`) — ningún criterio de este ticket la pide, y en una cocina real el equipo se turna tareas; sería una regla de negocio inventada, no un hallazgo de seguridad.

## Pendiente
- Pantalla para que el dueño autorice terminales (`autorizarTerminal`) y asigne PINs (`asignarPin`) — hoy solo vía script/seed, mismo patrón que la tabla de ruteo.
