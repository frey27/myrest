> **Documento de referencia (copia exportada).** Si algo aquí contradice `docs/00-decisiones-que-prevalecen.md`, **manda ese archivo**. Ver sus erratas.

# Catálogo de eventos — POS + CRM para restaurantes

2026-11-01 · Frey Mauricio Enciso Quichca

Una ficha por cada evento que los módulos publican: cuándo se publica, qué contiene, quién lo recibe y qué hace con él. Complementa el documento de arquitectura.

## Cómo leer este catálogo

Cada evento es un hecho ya ocurrido, escrito en pasado (`pedido.confirmado`), que un módulo publica y otros reciben; nadie lo modifica después. Cada módulo tiene una tabla con una fila por evento.

**Sobre común.** Todo evento viaja con estos campos, además de sus datos propios:

| Campo | Qué es |
|---|---|
| `id_evento` | Identificador único (UUID). Los receptores lo usan para no procesar dos veces el mismo evento. |
| `tipo` y `version` | Nombre del evento y número entero de versión (empieza en 1). |
| `id_local` | Sede donde ocurrió. Es el límite de aislamiento: ningún evento cruza de un local a otro. |
| `ocurrido_en` | Fecha y hora UTC en que pasó el hecho (no cuando se entregó). |
| `id_entidad` | Identificador de la cosa a la que le pasó (pedido, pago, comprobante…). El orden se garantiza por entidad. |
| `id_correlacion` | Hilo que une todos los eventos de una misma operación, por ejemplo un pedido de principio a fin. |
| `actor` | Id del usuario que lo causó, o `sistema` si fue automático. Nunca nombre ni PIN. |

**Reglas que valen para todos los eventos:**

1. Se guardan en la misma transacción que el cambio que los origina (patrón *outbox*); si el cambio falla, el evento no existe.
2. La entrega es *al menos una vez*: un receptor puede recibir el mismo evento dos veces, así que debe ignorar los repetidos por `id_evento`.
3. Dentro de una misma entidad llegan en orden; entre entidades distintas no hay orden garantizado.
4. No llevan datos personales: del cliente solo viaja su seudónimo (`id_cliente`), nunca nombre, DNI, teléfono ni dirección.
5. Llevan una copia de lo que el receptor necesita (nombre del producto, precio al momento de la venta) para que nadie consulte tablas ajenas.
6. Agregar un campo opcional no cambia la versión. Quitar o cambiar un campo exige versión nueva, y durante la transición el productor publica ambas.
7. Si un receptor falla tras los reintentos, el evento pasa a la cola de errores y salta una alerta; no se descarta.

En las tablas, `?` marca un campo opcional y `[]` una lista. Los montos van en soles con dos decimales y los tiempos en UTC.

## Identidad

Publica seis eventos sobre usuarios, roles y sesiones. Casi todos los módulos los reciben, porque necesitan saber quién es quién y qué puede hacer; los permisos se siguen validando siempre en el servidor, no con estos eventos.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `local.creado` | Se da de alta una sede nueva. | `id_local`, `nombre_local`, `ruc?`, `zona_horaria` | Carta y Facturación: crean la configuración vacía de la sede. |
| `usuario.creado` | El dueño o el administrador crea un usuario. | `id_usuario`, `alias`, `id_rol`, `activo` | Auditoría: lo registra. Resto: guarda el alias para mostrarlo en pantallas. |
| `usuario.desactivado` | Se desactiva un usuario (se va del negocio, pérdida de acceso). | `id_usuario`, `motivo?` | Todos: dejan de aceptar acciones suyas. Tiempo real: cierra sus sesiones abiertas. |
| `rol.actualizado` | Se crea o edita un rol o sus permisos. | `id_rol`, `nombre`, `permisos[]` | Tiempo real: avisa a las pantallas abiertas para refrescar lo que cada quien puede ver. |
| `sesion.iniciada` | Entra un usuario o cambia de usuario con PIN. | `id_usuario`, `id_terminal`, `metodo` (clave, PIN) | Auditoría: registra quién estuvo en qué terminal y a qué hora. |
| `pin.bloqueado` | Se alcanza el máximo de PIN erróneos (parámetro del MVP). | `id_usuario`, `id_terminal`, `intentos` | Tiempo real: alerta al encargado. Auditoría: lo registra. |

`rol.actualizado` no lleva el detalle de quién tiene ese rol: cada módulo consulta los permisos a Identidad mediante su contrato público.

## Carta

Publica cuatro eventos sobre productos y su disponibilidad. Los precios y nombres se copian al pedido en el momento de la venta, así que un cambio de carta nunca altera ventas ya hechas.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `producto.creado` | Se agrega un producto a la carta de una sede. | `id_producto`, `nombre`, `id_categoria`, `precio`, `afecta_igv`, `activo` | Cocina: lo deja disponible para asignarle estación. Facturación: guarda su tratamiento de impuesto. |
| `producto.actualizado` | Cambia nombre, precio, categoría, impuesto o se activa o desactiva. | `id_producto`, campos nuevos, `precio_anterior?`, `afecta_igv_anterior?` | Pedidos: usa el precio nuevo desde ese momento, sin tocar pedidos abiertos. Cocina: refresca el nombre en pantalla. |
| `producto.agotado` | Alguien marca un producto como agotado. | `id_producto`, `marcado_por`, `hasta?` (hora de reposición) | Pedidos: bloquea agregarlo al pedido. Tiempo real: avisa a las cajas abiertas. |
| `producto.repuesto` | Se vuelve a habilitar un producto agotado. | `id_producto`, `marcado_por` | Pedidos: permite venderlo otra vez. Tiempo real: avisa a las cajas abiertas. |

Vender un producto agotado no es un evento de Carta: lo registra Pedidos como `venta_forzada.registrada`, con el PIN del encargado.

## Pedidos

Publica ocho eventos, uno por cada hecho importante en la vida de un pedido. `id_entidad` es siempre el `id_pedido`, así que sus eventos llegan en orden. Los de salida (`pedido.listo`, `pedido.entregado`) los dispara Pedidos al recibir los eventos de Cocina y Delivery.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `pedido.creado` | Se abre un pedido (salón, llevar o delivery). | `id_pedido`, `canal`, `mesa?`, `id_cliente?` (seudónimo), `id_usuario` | Tiempo real: lo muestra en las pantallas de la sede. |
| `pedido.confirmado` | El pedido se envía a cocina (o se cobra, según el parámetro). | `id_pedido`, `canal`, `items[]` (`id_producto`, nombre, cantidad, precio unitario, notas), `subtotal`, `descuento`, `total` | Cocina: crea un ítem por producto en su estación (el ruteo depende del canal, ticket 35). Impresión: comanda. CRM: cuenta la compra del cliente. |
| `pedido.modificado` | Se agrega, quita o cambia un ítem ya confirmado. | `id_pedido`, `canal`, `cambios[]`, `total_nuevo`, `autorizado_por?` | Cocina: crea el ítem de una línea agregada (resolviendo su estación con la tabla de ruteo, que depende del canal), retira (no borra) el de una quitada, actualiza la cantidad de una cambiada. Impresión: reimprime la comanda marcada como modificada. |
| `pedido.cancelado` | Se cancela el pedido entero, con PIN si ya estaba en cocina. | `id_pedido`, `motivo`, `autorizado_por` | Cocina: retira los ítems. Pagos: si había pago, exige devolución. Delivery: libera la entrega. |
| `pedido.listo` | Todos los ítems del pedido están listos. | `id_pedido`, `canal` | Tiempo real: avisa a salón o a delivery. Delivery: lo deja pendiente de asignar. |
| `pedido.entregado` | Se entrega al cliente (mesa, mostrador o motorizado). | `id_pedido`, `entregado_en`, `minutos_totales` | Pagos: en contraentrega, habilita el cobro. CRM: registra la fecha de la última compra. |
| `pedido.cerrado` | Entregado y pagado por completo. | `id_pedido`, `total_final`, `medios_de_pago[]`, `id_cliente?` | Facturación: pide el comprobante a Pedidos. CRM: actualiza el gasto del cliente. Resumen diario: suma la venta. |
| `venta_forzada.registrada` | Se vende un producto agotado con PIN del encargado. | `id_pedido`, `id_producto`, `autorizado_por` | Resumen diario: la cuenta aparte. Auditoría: la registra. |

`pedido.confirmado` es el evento más grande y el más usado: carga la copia de los ítems, y por eso nadie más necesita consultar las tablas de Pedidos. `pedido.cerrado` no lleva DNI ni nombre: Facturación los pide a Pedidos por su contrato público cuando emite el comprobante.

## Pagos

Publica seis eventos sobre cobros, devoluciones y caja. Yape, Plin y transferencias se registran primero como «por confirmar» y quedan en la bandeja compartida hasta que alguien las confirma; un pedido no se cierra mientras tenga un pago sin confirmar.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `pago.registrado` | El cajero registra un cobro (efectivo, tarjeta, transferencia, Yape o Plin). | `id_pago`, `id_pedido`, `medio`, `monto`, `estado` (confirmado, por_confirmar), `referencia?` | Pedidos: marca el monto cobrado. Tiempo real: si es por confirmar, suena y muestra la alerta en la bandeja. |
| `pago.confirmado` | Alguien confirma en la bandeja que el dinero llegó. | `id_pago`, `confirmado_por`, `minutos_de_espera` | Pedidos: puede cerrarse. Tiempo real: retira la alerta en todas las cajas. Resumen diario: mide la demora de confirmación. |
| `pago.rechazado` | La confirmación falla (no llegó, monto distinto) o se anula el cobro. | `id_pago`, `motivo`, `rechazado_por` | Pedidos: reabre el saldo pendiente. Tiempo real: avisa al cajero que lo registró. |
| `devolucion.registrada` | Se devuelve dinero al cliente, con PIN del encargado. | `id_devolucion`, `id_pago`, `id_pedido`, `monto`, `motivo`, `autorizado_por` | Facturación: genera la nota de crédito si había comprobante. Resumen diario: la cuenta aparte. |
| `caja.abierta` | Un cajero abre su caja con un monto inicial. | `id_caja`, `id_usuario`, `monto_inicial` | Tiempo real: la muestra en las pantallas del encargado. |
| `caja.cerrada` | El cajero cierra su caja con lo contado. | `id_caja`, `esperado` por medio, `contado` por medio, `diferencia` | Resumen diario: incluye el cuadre. Auditoría: lo registra. |

El cuadre del motorizado no es un evento de Pagos: lo publica Delivery como `cuadre_motorizado.cerrado`. `pago.registrado` solo guarda la referencia que escribe el cajero (por ejemplo, los últimos dígitos de la operación), nunca datos de tarjeta.

## Cocina

Publica cuatro eventos. Un «ítem de cocina» es una línea del pedido asignada a una estación (en el piloto: horno, cocina y despacho); `id_entidad` es el `id_item`, y cada cambio de estado lleva el PIN de quien lo hizo y su hora.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `ruta_cocina.actualizada` | Se crea, cambia o desactiva una regla de ruteo (ticket 35: por producto, categoría, si la línea es un acompañamiento, y canal — la más específica gana). | `id_estacion`, `activa`, `id_producto?`, `id_categoria?`, `tipo_linea?`, `canal?` | Impresión: ajusta a qué impresora va cada comanda. |
| `item_cocina.en_preparacion` | Un cocinero toma el ítem en su pantalla. | `id_item`, `id_pedido`, `id_estacion`, `tomado_por` | Tiempo real: cambia el color en todas las pantallas. Resumen diario: mide el tiempo de espera. |
| `item_cocina.listo` | El cocinero lo marca listo. | `id_item`, `id_pedido`, `id_estacion`, `listo_por`, `minutos_preparacion` | Pedidos: cuando todos los ítems están listos, publica `pedido.listo`. Resumen diario: tiempos por estación. |
| `item_cocina.devuelto` | Despacho regresa un ítem a su estación (está mal o frío). | `id_item`, `motivo`, `devuelto_por` | Tiempo real: lo marca en rojo en la estación. Pedidos: retira el «pedido listo» si ya se había dado. |

Cocina decide a qué estación va cada ítem al recibir `pedido.confirmado`, con la tabla de rutas que mantiene este mismo módulo; por eso no hay un evento «item asignado»: el ítem nace ya en su estación.

## Impresión y Facturación

**Impresión** publica dos eventos, solo cuando algo sale mal o se repite a mano; imprimir con éxito es silencioso. Recibe de otros módulos (`pedido.confirmado`, `pedido.modificado`, `pago.registrado`) lo que debe imprimir.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `impresion.fallida` | Una impresión falla después de los reintentos. | `id_trabajo`, `tipo` (comanda, ticket, comprobante), `id_impresora`, `id_pedido?`, `error` | Tiempo real: alerta al encargado con el nombre de la impresora. Resumen diario: cuenta las fallas. |
| `impresion.reimpresa` | Alguien reimprime un documento a mano. | `id_trabajo`, `tipo`, `id_pedido?`, `reimpreso_por` | Auditoría: la registra, porque una reimpresión puede usarse para sacar dos veces un mismo ticket. |

**Facturación** publica seis eventos sobre el ciclo de cada comprobante electrónico. La serie y el correlativo los asigna el sistema, nunca el usuario. Si el proveedor (Nubefact u otro) no responde, el comprobante queda pendiente y se reintenta sin que el cajero haga nada.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `comprobante.emitido` | Se numera un comprobante y se envía al proveedor. | `id_comprobante`, `id_pedido`, `tipo` (boleta, factura), `serie`, `numero`, `total`, `igv` | Impresión: imprime el ticket con el número. Pedidos: guarda el número junto al pedido. |
| `comprobante.aceptado` | SUNAT, vía el proveedor, acepta el comprobante. | `id_comprobante`, `aceptado_en`, `hash?` | Pedidos: lo marca como facturado. Resumen diario: cuenta los comprobantes aceptados. |
| `comprobante.rechazado` | El proveedor o SUNAT lo rechaza. | `id_comprobante`, `codigo_error`, `mensaje` | Tiempo real: alerta al encargado para corregir. Pedidos: lo marca «facturación con error». |
| `comprobante.pendiente` | El proveedor no responde y se pone en cola de reintentos. | `id_comprobante`, `intentos`, `proximo_reintento` | Tiempo real: muestra «pendiente» si lleva más de lo permitido. Resumen diario: lo cuenta aparte. |
| `comprobante.anulado` | Se anula un comprobante ya emitido, con PIN del encargado. | `id_comprobante`, `motivo`, `autorizado_por` | Pedidos: lo marca anulado. Resumen diario: resta la venta. |
| `nota_credito.emitida` | Se emite una nota de crédito tras una devolución. | `id_nota`, `id_comprobante_origen`, `monto`, `motivo`, `serie`, `numero` | Impresión: imprime la nota. Resumen diario: resta el monto. |

Facturación no recibe datos personales por eventos: al ver `pedido.cerrado` pide a Pedidos, por su contrato público, la copia de la venta con el documento del cliente.

## CRM, Delivery y Reclamos

**CRM** publica tres eventos. El cliente existe en los eventos solo como `id_cliente` (seudónimo); su nombre, DNI, teléfono y dirección viven dentro de CRM y se entregan por contrato a quien tenga permiso.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `cliente.registrado` | El cajero registra a un cliente nuevo. | `id_cliente`, `tiene_dni` (sí o no), `origen` | Pedidos: puede asociarlo a pedidos. Resumen diario: cuenta clientes nuevos. |
| `cliente.segmento_cambiado` | El cliente pasa a otro grupo (nuevo, frecuente, top, dormido) por sus compras. | `id_cliente`, `segmento_anterior`, `segmento_nuevo` | Pedidos: muestra la etiqueta en caja. Resumen diario: cuenta los dormidos que volvieron. |
| `descuento_dni.aplicado` | Se aplica el descuento por DNI en un pedido. | `id_cliente`, `id_pedido`, `porcentaje`, `monto` | Resumen diario: suma los descuentos y su motivo. Auditoría: lo registra. |

**Delivery** publica cinco eventos. `id_entidad` es el `id_entrega`; en contraentrega el motorizado cobra, y el dinero se concilia en su cuadre.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `entrega.asignada` | Se asigna un pedido listo a un motorizado. | `id_entrega`, `id_pedido`, `id_motorizado`, `zona`, `cobra_contraentrega` (monto o 0) | Impresión: ticket de ruta. Tiempo real: lo muestra en el tablero de delivery. |
| `entrega.en_camino` | El motorizado sale con el pedido. | `id_entrega`, `salio_en` | Tiempo real: actualiza el tablero. CRM: puede avisar al cliente (fase posterior). |
| `entrega.entregada` | El motorizado confirma la entrega. | `id_entrega`, `id_pedido`, `entregada_en`, `cobrado`, `medio` | Pedidos: publica `pedido.entregado`. Pagos: registra el cobro de contraentrega. |
| `entrega.fallida` | No se pudo entregar (cliente ausente, dirección). | `id_entrega`, `id_pedido`, `motivo`, `registrado_por` | Pedidos: lo deja pendiente de decisión. Resumen diario: cuenta las entregas fallidas. |
| `cuadre_motorizado.cerrado` | El motorizado rinde cuentas al terminar su turno. | `id_motorizado`, `esperado`, `entregado`, `diferencia`, `cerrado_por` | Resumen diario: incluye el cuadre. Auditoría: lo registra. |

**Reclamos y resumen diario** publican tres eventos.

| Evento (v1) | Se publica cuando | Datos propios | Lo reciben y qué hacen |
|---|---|---|---|
| `reclamo.registrado` | Se registra un reclamo del cliente sobre un pedido. | `id_reclamo`, `id_pedido?`, `tipo`, `descripcion` (sin datos personales) | Resumen diario: lo cuenta por tipo. Tiempo real: avisa al encargado. |
| `reclamo.resuelto` | El encargado lo cierra con una respuesta. | `id_reclamo`, `resolucion`, `resuelto_por`, `horas_abierto` | Resumen diario: mide el tiempo de respuesta. Pagos: si la resolución es devolución, se hace por su flujo con PIN. |
| `resumen_diario.generado` | Se calcula el resumen de la sede al cierre del día. | `fecha`, `ventas_por_canal`, `pedidos`, `ticket_promedio`, `tiempos_por_estacion`, `cancelaciones`, `descuentos`, `mas_vendidos` | Nadie dentro del sistema: es una salida. Se muestra en pantalla y se guarda para consulta posterior. |

El campo `descripcion` de un reclamo es texto libre que escribe el encargado; la interfaz le avisa que no ponga nombres ni teléfonos.

## Matriz de receptores

Vista inversa de las fichas: qué eventos escucha cada pieza. Sirve para saber, antes de cambiar un evento, a quién afecta. Dos receptores no son módulos: **Tiempo real** es la pieza que empuja avisos a las pantallas, y **Registro de eventos** es la bitácora inmutable del núcleo, que guarda todos los eventos y es la fuente de la auditoría.

| Receptor | Eventos que escucha | Para qué |
|---|---|---|
| Identidad | Ninguno | Solo publica. |
| Carta | `local.creado` | Crear la carta vacía de la sede. |
| Pedidos | `producto.*`, `item_cocina.listo`, `item_cocina.devuelto`, `pago.registrado`, `pago.confirmado`, `pago.rechazado`, `comprobante.emitido`, `comprobante.aceptado`, `comprobante.rechazado`, `comprobante.anulado`, `entrega.entregada`, `entrega.fallida`, `usuario.desactivado` | Precios y disponibilidad, estado de cada pedido, cobros y número de comprobante. |
| Pagos | `pedido.cancelado`, `pedido.entregado`, `entrega.entregada`, `usuario.desactivado` | Exigir devolución al cancelar y registrar el cobro de contraentrega. |
| Cocina | `pedido.confirmado`, `pedido.modificado`, `pedido.cancelado`, `producto.creado`, `producto.actualizado`, `usuario.desactivado` | Crear, cambiar y retirar ítems en las estaciones. |
| Impresión | `pedido.confirmado`, `pedido.modificado`, `pago.registrado`, `comprobante.emitido`, `nota_credito.emitida`, `entrega.asignada`, `ruta_cocina.actualizada` | Imprimir comandas, tickets y notas; saber qué impresora usar. |
| Facturación | `local.creado`, `producto.creado`, `producto.actualizado`, `pedido.cerrado`, `devolucion.registrada` | Emitir comprobantes y notas de crédito. |
| CRM | `pedido.confirmado`, `pedido.entregado`, `pedido.cerrado` | Contar compras y mover al cliente de segmento. |
| Delivery | `pedido.listo`, `pedido.cancelado` | Tener la cola de pedidos por asignar. |
| Reclamos y resumen diario | Casi todos: ventas, tiempos, cancelaciones, descuentos, cuadres, devoluciones y reclamos | Armar el resumen de cada día. |
| Tiempo real | `rol.actualizado`, `usuario.desactivado`, `pin.bloqueado`, `producto.agotado`, `producto.repuesto`, `pago.registrado`, `pago.confirmado`, `pago.rechazado`, `item_cocina.*`, `pedido.*`, `impresion.fallida`, `comprobante.rechazado`, `comprobante.pendiente`, `entrega.*`, `reclamo.registrado` | Refrescar pantallas y sonar las alertas. |
| Registro de eventos | Todos | Auditoría, reproducción y análisis futuro. |

Los eventos sin receptor propio dentro del sistema (`resumen_diario.generado`) son salidas: los consume la pantalla del encargado.

## Pruebas de contrato

Cada ficha de este catálogo se convierte en un esquema tipado en el código, y las pruebas fallan si el código y el esquema se separan. Estas pruebas corren en cada cambio y bloquean la fusión si fallan.

| Prueba | Qué verifica | Falla cuando |
|---|---|---|
| Esquema del productor | Cada evento que el módulo publica cumple su esquema: sobre común completo, tipos y campos obligatorios. | Se publica un evento con un campo faltante o de otro tipo. |
| Esquema del receptor | Cada receptor procesa un ejemplo válido de cada evento que escucha, tanto de la versión actual como de la anterior si conviven. | Un cambio rompe la lectura de un evento. |
| Compatibilidad de versiones | Un evento nuevo solo agrega campos opcionales; si quita o cambia uno, debe llevar versión nueva. | Se cambia un campo sin subir la versión. |
| Idempotencia | Entregar dos veces el mismo `id_evento` deja el mismo resultado que entregarlo una vez. | El segundo envío duplica un pago, un ítem o un comprobante. |
| Orden por entidad | Los eventos de un mismo `id_entidad` se procesan en orden aun si llegan desordenados. | Un `pedido.entregado` se procesa antes de `pedido.listo` y deja un estado incorrecto. |
| Sin datos personales | Ningún evento contiene nombre, DNI, teléfono, dirección ni PIN. | Un campo coincide con la lista de datos prohibidos. |
| Salida confiable | El evento se guarda en la misma transacción que el cambio; si la transacción falla, no queda evento. | Existe un evento sin su cambio, o un cambio sin su evento. |
| Aislamiento por sede | Un receptor de la sede A no recibe ni procesa eventos de la sede B. | Se procesa un evento con otro `id_local`. |
| Cola de errores | Un evento que falla tras los reintentos va a la cola de errores y genera alerta. | Un evento se pierde o queda reintentándose sin fin. |

Para cada evento nuevo del catálogo, el ticket que lo crea debe incluir su esquema, un ejemplo válido y una prueba de productor y de receptor; el ticket no se da por terminado sin ellos. El dato exacto de reintentos y espera lo fija el ticket del núcleo de eventos (Épica 1).

