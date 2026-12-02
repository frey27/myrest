> **Documento de referencia (copia exportada).** Si algo aquí contradice `docs/00-decisiones-que-prevalecen.md`, **manda ese archivo**. Ver sus erratas.

# Tickets del MVP — POS + CRM para restaurantes

2026-11-01 · Frey Mauricio Enciso Quichca

Tickets ordenados por dependencia, listos para que Claude Code los cree como issues en GitHub. Cada uno trae sus criterios de aceptación y sus pruebas.

## Cómo usar los tickets

Son 13 épicas con 71 tickets, ordenados para construirse de arriba abajo; cada épica depende de las anteriores. Claude Code los convierte en *issues* de GitHub, uno por ticket, y los toma de a uno.

**Formato de cada ticket**

- **ID y título:** `E4-03 Cancelar pedido con PIN`. La letra E es la épica.
- **Depende de:** tickets que deben estar terminados antes.
- **Qué se construye:** una frase con el resultado visible.
- **Criterios de aceptación:** lista de cosas que se pueden comprobar. Si no se puede comprobar, no es un criterio.
- **Pruebas:** las que deben existir; las de la regla "punto 1" (API con base de datos real) son obligatorias en todo ticket con lógica.
- **Eventos:** los del catálogo que publica o recibe; su esquema se crea en este mismo ticket.
- **Parámetros:** los números de la tabla de parámetros del MVP que usa, por nombre; nunca se escriben a mano en el código.

**Etiquetas.** Las del MVP: `ready-for-agent` (listo para tomarse), `needs-info` (falta un dato del dueño), `blocked` (espera a otro ticket) y `ready-for-human` (lo debe hacer una persona, como el alta con el proveedor de facturación).

**Terminado significa:** los criterios se cumplen; las pruebas del ticket y todas las anteriores pasan; las reglas de arquitectura pasan; hay una nota breve de lo que cambió y de cualquier decisión tomada; y los eventos nuevos tienen su ficha actualizada en el catálogo.

**Orden.** Dentro de cada épica, los tickets se hacen en el orden listado. Entre épicas, se respeta la columna «Depende de»; dos épicas sin dependencia entre sí pueden avanzar en paralelo.

## Archivo de instrucciones para Claude Code

Copiar tal cual a la raíz del repositorio como `CLAUDE.md`. Claude Code lo lee al empezar cada sesión, así que las reglas no dependen de que alguien las recuerde.

```
# POS + CRM para restaurantes

Sistema de punto de venta con CRM para restaurantes del Perú. Multi-local (sede), una base de datos compartida con aislamiento por sede.

## Documentos de referencia (en /docs)
- MVP: alcance, módulos, tabla de parámetros, orden de construcción
- Arquitectura: componentes, fronteras, despliegue
- Catálogo de eventos: una ficha por evento
- Tickets: lista de trabajo con criterios de aceptación

## Stack
TypeScript, Node.js 26 LTS, monorepo, React/Next.js (PWA), PostgreSQL 18 con RLS, Google Cloud (Cloud Run, Cloud SQL, Pub/Sub), Terraform.

## Seis reglas que no se rompen
1. Cada módulo es dueño de sus tablas. Nadie más las lee ni las escribe.
2. Los módulos se hablan solo por contratos públicos tipados y por eventos.
3. Prohibidas las consultas entre módulos. Los datos que otro módulo necesita se copian en el momento de la venta.
4. Todo evento lleva id único, id de sede, hora, versión y se guarda en la misma transacción que el cambio. Los receptores son idempotentes.
5. Cada contrato y cada evento tiene prueba de contrato.
6. Cada módulo tiene sus propias migraciones.
Las reglas 1 a 3 las hace cumplir una prueba automática de arquitectura; si falla, no se fusiona.

## Reglas de trabajo
- Un ticket a la vez, en el orden del documento de tickets.
- Escribir primero la prueba, ver que falla y luego el código.
- Las pruebas de API usan PostgreSQL real, no simulado. Proveedores externos (facturación, impresión, WhatsApp) se prueban con dobles detrás de un puerto.
- Ningún valor de la tabla de parámetros va escrito a mano en el código.
- Los permisos se validan siempre en el servidor.
- Ningún evento, registro ni log lleva nombre, DNI, teléfono, dirección ni PIN.
- No adivinar un dato del negocio: si falta, marcar el ticket `needs-info` y seguir con otro.

## Terminado
Criterios cumplidos, pruebas propias y anteriores en verde, regla de arquitectura en verde, ficha de evento actualizada, nota breve del cambio.

## Etiquetas
ready-for-agent, needs-info, blocked, ready-for-human.
```

Si el repositorio ya tiene un `CLAUDE.md`, se agrega este contenido sin borrar lo existente.

## Épica 0: base del proyecto

Deja el repositorio listo para que cualquier módulo se construya encima: estructura, reglas automáticas, base de datos, integración continua y nube. No depende de nada.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E0-01 | Monorepo y estructura de módulos | — | Carpetas para las tres piezas (API principal, Tiempo real, Trabajador), la web y un paquete por módulo del MVP. Desde la raíz funcionan `build`, `lint` y `test`. | `test` corre y pasa con una prueba de ejemplo por pieza. |
| E0-02 | Prueba automática de arquitectura | E0-01 | Falla si un módulo importa código interno de otro, lee tablas ajenas o se salta el contrato público. Solo se puede importar el contrato público. | Un caso de ejemplo con importación prohibida hace fallar la prueba; el caso corregido pasa. |
| E0-03 | Base de datos, migraciones por módulo y aislamiento por sede | E0-01 | PostgreSQL con un esquema por módulo y migraciones propias de cada uno. Toda tabla con datos de sede lleva `id_local` y política RLS. | Con dos sedes de ejemplo, una consulta de la sede A nunca devuelve filas de la sede B, ni con el filtro olvidado. |
| E0-04 | Integración continua | E0-02, E0-03 | En cada cambio corren construcción, pruebas, arquitectura y contratos. Un fallo bloquea la fusión. | Un cambio que rompe una prueba queda bloqueado en un cambio de ejemplo. |
| E0-05 | Infraestructura como código en GCP (São Paulo) | E0-01 | Terraform crea Cloud Run, Cloud SQL, Pub/Sub, Secret Manager y Cloud Storage. Alertas de gasto en US$50 y US$100. Sin secretos en el repositorio. | `terraform plan` limpio; el entorno de prueba responde a una verificación de salud. |
| E0-06 | Entorno local de desarrollo | E0-03 | Un solo comando levanta Postgres, el emulador de Pub/Sub con datos de ejemplo de dos sedes. | El comando corre desde cero en una máquina limpia y las pruebas pasan contra ese entorno. |

Etiquetas: todos `ready-for-agent`, salvo E0-05, que es `ready-for-human` (alguien debe crear el proyecto de Google Cloud y darle acceso a Claude Code).

## Épica 1: núcleo de eventos

La tubería por la que los módulos se hablan: sobre común, salida confiable, receptores idempotentes, orden, errores y aviso a pantallas. Cada regla del catálogo de eventos se implementa aquí una sola vez. Depende de la Épica 0.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E1-01 | Sobre común y esquemas tipados | E0-04 | Un tipo base con `id_evento`, `tipo`, `version`, `id_local`, `ocurrido_en`, `id_entidad`, `id_correlacion` y `actor`. Cada evento nuevo se declara con su esquema y un ejemplo válido. | Un evento sin un campo del sobre no compila ni valida. |
| E1-02 | Salida confiable (outbox) y publicación | E1-01 | El evento se guarda en la misma transacción que el cambio. El Trabajador lo publica en Pub/Sub y lo marca como enviado. | Si la transacción falla no queda evento; si Pub/Sub está caído, el evento queda pendiente y sale al volver. |
| E1-03 | Receptor idempotente | E1-02 | Un ayudante que registra los `id_evento` ya procesados y descarta repetidos. Todo receptor lo usa. | Entregar el mismo evento dos veces deja el mismo resultado que una vez. |
| E1-04 | Orden por entidad, reintentos y cola de errores | E1-03 | Los eventos de un mismo `id_entidad` se procesan en orden. Tras los reintentos configurados un evento va a la cola de errores y salta una alerta. | Eventos desordenados de una entidad se procesan en orden; un receptor que siempre falla termina en la cola de errores con alerta. |
| E1-05 | Registro de eventos (bitácora inmutable) | E1-02 | Todo evento queda guardado sin posibilidad de editarlo ni borrarlo. Se puede consultar por pedido, por sede y por fecha. | Un intento de modificar un evento guardado falla. |
| E1-06 | Pieza de Tiempo real | E1-03 | Las pantallas abiertas de una sede reciben avisos de los eventos que les interesan, y solo de su sede. Si se pierde la conexión, al volver recuperan lo que se perdieron. | Una pantalla de la sede A no recibe avisos de la sede B; tras una desconexión simulada, el estado se recupera. |
| E1-07 | Pruebas de contrato base y filtro de datos personales | E1-01 | Plantilla de pruebas de contrato para productor y receptor. Una prueba revisa que ningún evento contenga nombre, DNI, teléfono, dirección ni PIN. | Un evento de ejemplo con un DNI hace fallar la prueba. |

Etiquetas: todos `ready-for-agent`. Los números de reintentos y de espera los fija E1-04 como parámetros de la tabla del MVP.

## Épica 2: Identidad, roles y parámetros

Quién entra, qué puede hacer y cómo se configura cada sede. Los permisos se validan siempre en el servidor. Publica los eventos de Identidad del catálogo. Depende de las Épicas 0 y 1.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E2-01 | Alta de sede y dueño con acceso seguro | E1-02 | Se crea una sede y su usuario dueño con Identity Platform y verificación en dos pasos. Publica `local.creado`. | Una sede nueva queda aislada de las demás; el dueño no entra sin el segundo paso. |
| E2-02 | Roles y permisos editables | E2-01 | Roles de fábrica (dueño, encargado, cajero, cocinero, motorizado, portero) y roles propios con permisos a elección. El servidor niega toda acción sin permiso. Publica `rol.actualizado`. | Un cajero sin permiso de anular recibe rechazo al llamar a la API, aunque la pantalla no muestre el botón. |
| E2-03 | Usuarios y desactivación | E2-02 | Alta, edición y desactivación de usuarios. Publica `usuario.creado` y `usuario.desactivado`; al desactivar se cierran sus sesiones. | Un usuario desactivado no puede ejecutar ninguna acción aunque conserve una sesión abierta. |
| E2-04 | Cambio rápido de usuario con PIN y bloqueo | E2-03 | En una terminal compartida se cambia de usuario con un PIN. Tras el máximo de intentos fallidos (parámetro) se bloquea y se avisa al encargado. Publica `sesion.iniciada` y `pin.bloqueado`. | Con un PIN erróneo repetido se bloquea; un PIN correcto no abre el usuario de otra sede. |
| E2-05 | Tabla de parámetros por sede y módulos activos | E2-02 | Cada valor de la tabla de parámetros del MVP se guarda por sede y se edita desde una pantalla. Cada sede tiene una lista de módulos activos; un módulo apagado no responde ni aparece. | Cambiar un parámetro en una sede no cambia otra; apagar el módulo de Delivery quita sus rutas y sus pantallas. |

Etiquetas: todos `ready-for-agent`. Los valores iniciales de los parámetros los completa el dueño en la tabla del documento del MVP; los que falten se marcan `needs-info`.

## Épica 3: Carta

Lo que se vende: categorías, productos, precios y disponibilidad. Publica los eventos de Carta del catálogo. Depende de la Épica 2.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E3-01 | Categorías y productos | E2-05 | Crear, editar y desactivar categorías y productos con nombre, precio y si lleva IGV. Cada sede tiene su propia carta. Publica `producto.creado` y `producto.actualizado`. | Un precio cambiado se refleja en el evento con el precio anterior; un producto de la sede A no aparece en la B. |
| E3-02 | Marcar agotado y reponer | E3-01 | El encargado marca un producto como agotado, con hora de reposición opcional, y lo repone. Publica `producto.agotado` y `producto.repuesto`. | Un producto agotado no se puede agregar a un pedido (se prueba en E4-06 con la venta forzada). |
| E3-03 | Pantalla de administración de la carta | E3-02 | Lista con búsqueda, edición rápida de precio y botón de agotado, usable en tablet. | Prueba de extremo a extremo: editar un precio y verlo en la API. |
| E3-04 | Carga inicial de la carta del piloto | E3-01 | Importar la carta de una sede desde un archivo CSV, con vista previa y lista de errores antes de confirmar. | Un CSV con una fila errónea no carga nada y dice cuál es. |

Etiquetas: E3-04 es `needs-info` hasta que el dueño entregue la carta de la pollería (productos, precios, categorías); el resto `ready-for-agent`.

## Épica 4: Pedidos

El centro del sistema: toma el pedido, lo envía a cocina y lo sigue hasta cerrarlo. Cada ítem guarda una copia del nombre y del precio al momento de la venta. Publica los ocho eventos de Pedidos del catálogo. Depende de las Épicas 2 y 3.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E4-01 | Crear pedido y agregar ítems | E3-02 | Se abre un pedido por canal (salón, llevar, delivery) y se agregan ítems con cantidad y nota. Cada ítem copia nombre y precio. Un producto agotado se rechaza. Publica `pedido.creado`. | Cambiar el precio en la carta después no altera un pedido ya creado. |
| E4-02 | Confirmar pedido y enviarlo a cocina | E4-01 | Al confirmar (según el parámetro de cuándo pasa a cocina) se calculan totales y descuento y se publica `pedido.confirmado` con la copia de los ítems. | El evento trae todos los datos que Cocina e Impresión necesitan sin consultar a Pedidos. |
| E4-03 | Modificar un pedido confirmado | E4-02 | Agregar, quitar o cambiar ítems según las reglas del parámetro de edición; si ya está en preparación pide PIN. Publica `pedido.modificado`. | Sin PIN no se puede quitar un ítem en preparación; el total nuevo es correcto. |
| E4-04 | Cancelar pedido con PIN | E4-02 | Cancelar pide motivo y PIN si ya estaba en cocina. Publica `pedido.cancelado`. | Un cancelado no se puede cerrar ni cobrar; el motivo queda registrado. |
| E4-05 | Estados del pedido: listo, entregado y cerrado | E4-02, E6-04 | Pedidos pasa a listo al recibir todos los `item_cocina.listo`, a entregado al confirmarse la entrega y a cerrado cuando está entregado y pagado. Publica `pedido.listo`, `pedido.entregado` y `pedido.cerrado`. | Un pedido con un pago por confirmar no se cierra; los eventos llegan en orden aunque se entreguen repetidos. |
| E4-06 | Venta forzada de producto agotado | E4-01 | Con PIN del encargado se vende un producto agotado y queda marcado. Publica `venta_forzada.registrada`. | Sin PIN no se permite; con PIN queda el registro. |
| E4-07 | Pantalla de toma de pedidos | E4-03 | Pantalla de caja/mesero en PWA: elegir productos, ver el pedido y confirmar, usable en tablet y con poca conexión (reintenta al volver). | Prueba de extremo a extremo: un pedido de salón completo desde la pantalla hasta el evento. |

Etiquetas: todos `ready-for-agent`. E4-05 queda `blocked` hasta terminar E6-04 (Cocina); las demás siguen sin esperar.

## Épica 5: Pagos y caja

Cobrar, confirmar los pagos por Yape o Plin, devolver dinero y cuadrar la caja. Es la pieza que permite probar la confirmación manual en el piloto. Publica los seis eventos de Pagos del catálogo. Depende de la Épica 4.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E5-01 | Abrir y cerrar caja | E4-01 | Cada cajero abre su caja con un monto inicial y la cierra contando lo recibido por medio de pago; el sistema muestra la diferencia. Publica `caja.abierta` y `caja.cerrada`. | Vender en efectivo y contar menos deja una diferencia negativa exacta. |
| E5-02 | Cobro en efectivo, tarjeta y transferencia, con pago mixto | E5-01, E4-02 | Se registran uno o varios pagos para un mismo pedido, con vuelto en efectivo. La tarjeta se cobra en el POS externo y aquí solo se anota la referencia. Publica `pago.registrado`. | Dos pagos que suman el total cierran el saldo; un pago mayor devuelve vuelto, no saldo negativo. |
| E5-03 | Yape y Plin por confirmar con bandeja compartida | E5-02, E1-06 | El pago queda «por confirmar» y aparece en una bandeja que ven todas las cajas, con sonido y aviso visual. Cualquiera con permiso lo confirma o rechaza. Publica `pago.confirmado` y `pago.rechazado`. | Un pago registrado en la caja 1 suena en la 2; al confirmarlo en la 2 desaparece de la 1; un pedido con pago pendiente no se cierra. |
| E5-04 | Devolución con PIN | E5-02 | Devolver dinero pide motivo y PIN del encargado, y queda ligado al pago original. Publica `devolucion.registrada`. | No se puede devolver más de lo cobrado; sin PIN se rechaza. |
| E5-05 | Pantallas de caja y de bandeja | E5-03 | Pantalla de cobro con el total, medios de pago y vuelto; pantalla de bandeja de pagos por confirmar con tiempo de espera de cada uno. | Prueba de extremo a extremo: cobrar con Yape y confirmar desde otra terminal. |

Etiquetas: todos `ready-for-agent`. Las pruebas de E5-03 son las que reproducen el escenario del piloto con varias cajas.

## Épica 6: Cocina

Reparte cada pedido por estaciones y deja que el equipo marque avance con su PIN. En el piloto las estaciones son horno, cocina y despacho, pero se crean y se editan por sede. Publica los cuatro eventos de Cocina del catálogo. Depende de la Épica 4 (hasta E4-02) y de E1-06.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E6-01 | Estaciones y tabla de rutas | E3-01 | Se crean estaciones y se indica a cuál va cada producto. Un producto sin ruta va a la estación por defecto. Publica `ruta_cocina.actualizada`. | Cambiar la ruta de un producto no altera ítems ya enviados. |
| E6-02 | Ítems de cocina al confirmar un pedido | E6-01, E4-02 | Al recibir `pedido.confirmado`, Cocina crea un ítem por producto en la estación que le toca. Recibirlo dos veces no duplica ítems. | Mismo evento entregado dos veces: la misma cantidad de ítems. |
| E6-03 | Pantalla de cocina por estación | E6-02, E1-06 | Cada estación ve sus ítems nuevos, con sonido al llegar uno, color según el estado y tiempo transcurrido. | Prueba de extremo a extremo: confirmar un pedido en caja y ver el ítem en la pantalla correcta. |
| E6-04 | Estados en preparación y listo con PIN | E6-03, E2-04 | El cocinero toma el ítem y lo marca listo con su PIN; queda registrado quién y cuándo. Publica `item_cocina.en_preparacion` e `item_cocina.listo`. | Sin PIN no cambia el estado; el tiempo de preparación queda correcto. |
| E6-05 | Devolución de ítem desde despacho | E6-04 | Despacho puede devolver un ítem a su estación con motivo. Publica `item_cocina.devuelto`. | Un pedido ya dado por listo vuelve a no listo cuando se devuelve un ítem. |
| E6-06 | Reacción a modificaciones y cancelaciones | E6-02, E4-03, E4-04 | Al recibir `pedido.modificado` o `pedido.cancelado`, los ítems se actualizan o se retiran, y los que ya estaban listos quedan marcados. | Cancelar un pedido a medias deja sus ítems retirados y no suena de nuevo. |

Etiquetas: todos `ready-for-agent`. Si el piloto pide más estaciones o distinto reparto, se cambian en la tabla de rutas sin tocar el código.

## Épica 7: Impresión

Comandas por estación y tickets de venta en impresoras térmicas, con un agente local en cada sede y un respaldo por el navegador. Publica `impresion.fallida` e `impresion.reimpresa`. Depende de las Épicas 4 y 6.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E7-01 | Puerto de impresión y doble de prueba | E4-02 | Una interfaz única `Impresora` con un doble que guarda lo «impreso» en memoria. Ningún módulo habla con el hardware directo. | Los demás tickets de la épica se prueban con el doble. |
| E7-02 | Comanda por estación | E7-01, E6-01 | Al recibir `pedido.confirmado` o `pedido.modificado` se genera una comanda por estación y se envía a su impresora. Una modificación sale marcada como tal. | Un pedido con productos de dos estaciones genera dos comandas, cada una con sus ítems. |
| E7-03 | Ticket de venta | E7-01, E5-02 | Al registrarse el pago se imprime el ticket con ítems, total, medio de pago y, si existe, el número del comprobante. | El ticket muestra el mismo total que el pedido. |
| E7-04 | Agente local y respaldo por navegador | E7-02 | Un programa instalable en un computador de la sede recibe los trabajos y los envía a la impresora por ESC/POS. Si el agente no responde, la pantalla ofrece imprimir por WebUSB. | Con el agente apagado, el trabajo queda en cola y se imprime al volver; el respaldo imprime la misma comanda. |
| E7-05 | Fallas y reimpresión | E7-04 | Tras los reintentos se publica `impresion.fallida` y se alerta al encargado. Reimprimir queda registrado con quien lo hizo y publica `impresion.reimpresa`. | Una impresora desconectada genera la alerta; una reimpresión aparece en la bitácora con su usuario. |

Etiquetas: E7-04 es `needs-info` hasta saber el ancho del papel (58 u 80 mm) y el modelo de impresora de cada sede; el resto `ready-for-agent`. E7-01 a E7-03 no esperan ese dato porque usan el doble.

## Épica 8: Facturación SUNAT

Boletas, facturas, anulaciones y notas de crédito a través de un proveedor autorizado (Nubefact u otro), siempre detrás de un puerto para poder cambiarlo. Publica los seis eventos de Facturación del catálogo. Depende de las Épicas 4 y 5; no bloquea el cobro.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E8-01 | Puerto del proveedor y doble de prueba | E4-05 | Una interfaz única `ProveedorFacturacion` (enviar, consultar, anular) y un doble que simula aceptado, rechazado y caído. | Los demás tickets de la épica se prueban solo con el doble. |
| E8-02 | Emisión de boleta y factura | E8-01 | Al recibir `pedido.cerrado`, pide a Pedidos la copia de la venta y emite el comprobante con serie y correlativo asignados por el sistema, sin saltos ni repetidos. Una boleta mayor a S/ 700 exige documento del cliente. Publica `comprobante.emitido`. | Dos emisiones simultáneas nunca repiten número; una boleta de S/ 701 sin documento se rechaza antes de enviar. |
| E8-03 | Impuestos por vigencia | E8-02 | La tasa de impuestos del régimen MYPE (IGV más IPM) es un parámetro con fecha de vigencia: 10,5 % en 2026, 12 % en 2027 y 18 % desde 2028. Cada comprobante usa la tasa vigente en su fecha. | Un comprobante con fecha de 2027 usa 12 %; uno de 2026, 10,5 %. |
| E8-04 | Aceptado, rechazado y pendiente con reintentos | E8-02, E1-04 | El resultado del proveedor actualiza el estado. Si el proveedor no responde, el comprobante queda pendiente y se reintenta solo. Publica `comprobante.aceptado`, `comprobante.rechazado` y `comprobante.pendiente`. | Con el doble caído, el cobro no se detiene y el comprobante sale al volver el proveedor. |
| E8-05 | Anulación y nota de crédito | E8-04, E5-04 | El encargado anula un comprobante con PIN. Una devolución con comprobante genera su nota de crédito. Publica `comprobante.anulado` y `nota_credito.emitida`. | Anular un comprobante ya anulado se rechaza; la nota de crédito referencia al comprobante origen. |
| E8-06 | Pantalla de comprobantes | E8-04 | Lista por fecha y estado con búsqueda por número, y botón de reintento para los rechazados o pendientes. | Prueba de extremo a extremo: corregir y reenviar un rechazado. |
| E8-07 | Alta y credenciales con el proveedor | E8-01 | Cuenta del proveedor creada, series autorizadas y credenciales guardadas en Secret Manager. | Una emisión de prueba en el entorno de pruebas del proveedor sale aceptada. |

Etiquetas: E8-07 es `ready-for-human` (lo debe hacer el dueño con el proveedor); el resto `ready-for-agent`. Hasta que E8-07 esté, todo se prueba contra el doble.

## Épica 9: CRM

Registrar clientes, aplicar el descuento por DNI y agruparlos según cuánto compran. Los datos personales viven solo dentro de CRM; hacia afuera salen como `id_cliente`. Publica los tres eventos de CRM del catálogo. Depende de las Épicas 4 y 5.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E9-01 | Registro y búsqueda de clientes | E4-01 | El cajero registra un cliente con nombre, DNI y teléfono en segundos y lo busca por DNI o teléfono. Publica `cliente.registrado` con solo el `id_cliente`. | El evento no contiene nombre, DNI ni teléfono; buscar por DNI devuelve el cliente correcto. |
| E9-02 | Asociar cliente al pedido y descuento por DNI | E9-01, E4-02 | Al ligar un cliente a un pedido se aplica el descuento por DNI según el parámetro (porcentaje y condiciones). Publica `descuento_dni.aplicado`. | Un cliente sin DNI no recibe descuento; el descuento aparece en el total y en el evento. |
| E9-03 | Segmentos de cliente | E9-02, E4-05 | A partir de `pedido.confirmado`, `pedido.entregado` y `pedido.cerrado` se calcula el segmento (nuevo, frecuente, top, dormido) con las reglas de la tabla de parámetros. Publica `cliente.segmento_cambiado`. | Un cliente que supera el umbral de compras pasa a top; sin compras en el plazo, a dormido. |
| E9-04 | Ficha del cliente | E9-03 | Pantalla con datos, segmento, historial de pedidos y total gastado. Solo la ven roles con permiso. | Un cajero sin ese permiso no puede abrir la ficha desde la API. |

Etiquetas: todos `ready-for-agent`. Los umbrales de los segmentos y el porcentaje del descuento son parámetros que completa el dueño; mientras tanto el ticket usa los valores por defecto de la tabla.

## Épica 10: Delivery

De que el pedido está listo hasta que el motorizado rinde cuentas. En el piloto el delivery es el 30 a 40 % de las ventas, así que la contraentrega y el cuadre del motorizado son parte del MVP. Publica los cinco eventos de Delivery del catálogo. Depende de las Épicas 4, 5 y 6.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E10-01 | Motorizados y zonas | E2-03 | Se crean motorizados (usuarios con rol motorizado) y zonas de reparto con su costo de envío, editables por sede. | El costo de la zona se suma al pedido de delivery. |
| E10-02 | Cola y asignación de pedidos listos | E10-01, E4-05 | Al recibir `pedido.listo` de un pedido delivery, aparece en la cola; el encargado lo asigna a un motorizado, que puede llevar varios. Publica `entrega.asignada`. | Un pedido cancelado sale de la cola; uno no puede asignarse dos veces. |
| E10-03 | Estados de la entrega desde el celular del motorizado | E10-02 | Pantalla móvil con sus pedidos: marcar en camino, entregada o fallida (con motivo). Publica `entrega.en_camino`, `entrega.entregada` y `entrega.fallida`. | Marcar entregada dispara `pedido.entregado`; marcar fallida deja el pedido pendiente de decisión. |
| E10-04 | Cobro en contraentrega | E10-03, E5-02 | Si la entrega cobra, el monto cobrado y el medio quedan registrados a nombre del motorizado. Un Yape o Plin cobrado en la puerta entra a la bandeja por confirmar. | Un pedido de delivery contraentrega se cierra solo cuando el motorizado entrega y el pago queda confirmado. |
| E10-05 | Cuadre del motorizado | E10-04 | Al terminar su turno, el motorizado rinde: se compara lo que debía entregar con lo que entrega, por medio de pago. Publica `cuadre_motorizado.cerrado`. | Una diferencia queda registrada con su monto y no se puede borrar. |
| E10-06 | Ticket de ruta | E10-02, E7-01 | Al asignar, se imprime el ticket de ruta con los pedidos, direcciones y montos a cobrar. | El ticket muestra la misma suma a cobrar que el cuadre espera. |

Etiquetas: todos `ready-for-agent`. Las zonas y costos reales los entrega el dueño; mientras tanto se usan zonas de ejemplo.

## Épica 11: Reclamos y resumen diario

Registrar los reclamos de los clientes y entregar al dueño un resumen de cada día armado solo con los eventos, sin tocar las tablas de otros módulos. Publica `reclamo.registrado`, `reclamo.resuelto` y `resumen_diario.generado`. Depende de las Épicas 4 a 10.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E11-01 | Registro y resolución de reclamos | E4-05 | El encargado registra un reclamo (tipo, pedido opcional, descripción) y lo cierra con una respuesta. Publica `reclamo.registrado` y `reclamo.resuelto`. | El tiempo abierto se calcula bien; un reclamo resuelto no se reabre. |
| E11-02 | Cálculo del resumen diario desde eventos | E1-05, E10-05 | Al cierre del día de cada sede se calcula: ventas por canal, pedidos, ticket promedio, tiempos por estación, cancelaciones y descuentos con su motivo, más vendidos, entregas de delivery y reclamos. Publica `resumen_diario.generado`. | Con un día de eventos de ejemplo, cada cifra coincide con la suma hecha a mano. |
| E11-03 | Resumen sin duplicar ni perder ventas | E11-02, E8-05 | Las devoluciones, anulaciones y ventas forzadas se restan o se cuentan aparte según corresponda. Recalcular el mismo día da el mismo resultado. | Entregar los eventos de un día dos veces y en otro orden da el mismo resumen. |
| E11-04 | Pantalla de resumen y de reclamos | E11-02, E11-01 | El dueño ve el resumen de cualquier día y por sede; el encargado ve los reclamos abiertos. | Un encargado de la sede A no ve el resumen de la sede B. |

Etiquetas: todos `ready-for-agent`. La hora de cierre del día de cada sede es un parámetro de la tabla del MVP.

## Épica 12: carga, homologación y cierre del MVP

Comprueba que todo junto aguanta el piloto y lo deja listo para usarse en las tres sedes. El MVP está terminado cuando esta épica está completa. Depende de todas las anteriores.

| ID | Ticket | Depende de | Criterios de aceptación | Pruebas |
|---|---|---|---|---|
| E12-01 | Prueba de carga | Épicas 4 a 11 | Se simulan 400 pedidos en un día de trabajo (diseñado para 500) con picos de hora de almuerzo y cena, en las tres sedes a la vez. Ninguna pantalla tarda más de lo definido en la tabla de parámetros y no se pierde ningún evento. | El informe muestra tiempos por operación y cero eventos en la cola de errores. |
| E12-02 | Pruebas de extremo a extremo del cobro y la cocina | Épicas 4 a 6 | Dos recorridos completos con navegador: pedido, cocina, listo, cobro con Yape confirmado desde otra caja, cierre. Una cancelación con PIN. | Los dos recorridos pasan en la integración continua. |
| E12-03 | Aislamiento entre sedes | Épicas 2 a 11 | Con las tres sedes cargadas, ningún usuario, pedido, pago, comprobante, cliente ni evento de una sede aparece en otra, ni por API ni por pantalla ni por avisos en tiempo real. | Una batería de pruebas intenta cruzar sedes por cada ruta y todas son rechazadas. |
| E12-04 | Homologación con el proveedor de facturación | E8-07 | Boleta, factura, anulación y nota de crédito emitidas en el entorno de pruebas del proveedor y aceptadas. | Los cuatro casos quedan registrados con su respuesta del proveedor. |
| E12-05 | Puesta en marcha en la primera sede | E12-01 a E12-04 | Datos iniciales cargados (carta, usuarios, estaciones, zonas), impresoras probadas, una guía corta de uso por rol y un plan para volver al papel si algo falla durante el día. | Un día de ensayo sin clientes con pedidos de prueba en todos los canales. |

Etiquetas: E12-04 y E12-05 son `ready-for-human` (requieren al dueño, al proveedor y a las sedes); E12-01 a E12-03 son `ready-for-agent`.

Terminado el MVP, lo que sigue (planes, precios y los módulos posteriores) se planifica con los datos del piloto.

