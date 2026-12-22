> **Documento de referencia (copia exportada).** Si algo aquí contradice `docs/00-decisiones-que-prevalecen.md`, **manda ese archivo**. Ver sus erratas.

# MVP — Especificación para Claude Code (POS + CRM)

2026-10-29 · Frey Mauricio Enciso Quichca

Este documento reúne todo lo que Claude Code necesita para construir el MVP de un POS con CRM para restaurantes: qué hace cada módulo, sus reglas, sus pruebas y los parámetros que debes llenar.

## 1. Alcance del MVP

El MVP permite que un solo local venda por salón, para llevar y por delivery, cobre, emita boleta o factura electrónica, trabaje con cocina por estaciones y quede con todos los datos limpios para analizarlos después. Sirve para probar el sistema en una sede de la pollería familiar, incluida la confirmación manual de Yape y Plin.

**Qué entra**

- Una cuenta con un local, usuarios, roles editables y PIN.
- Carta editable con categorías, variantes, combos y precios.
- Pedidos de salón, llevar y delivery, con descuentos y cupones.
- Pagos en efectivo, tarjeta (POS externo), transferencia y Yape/Plin con bandeja de confirmación manual.
- Cocina por estaciones (piloto: horno, cocina, despacho).
- Ticket de venta y de cocina (ESC/POS, una impresora USB).
- Boleta, factura y nota de crédito por un PSE/OSE (Nubefact), con reintentos.
- CRM básico: cliente, consentimiento y historial de compras.
- Delivery básico: zonas, viajes, estado del motorista, cobro contra entrega y cuadre.
- Registro interno de reclamos y resumen diario.
- Registro de eventos con fecha-hora de todo lo que ocurre.

**Qué no entra** (queda para fases posteriores)

- Modo sin conexión, inventario, compras a proveedores.
- Confirmación automática de Yape/Plin, pasarelas de pago.
- GPS del motorizado, asignación automática y optimización de rutas.
- Agente de WhatsApp, asistente del dueño y predicciones.
- Varios locales bajo una cuenta del dueño, varias impresoras, lector de código de barras.
- Tableros avanzados de analítica.

**Cuándo se considera listo** (criterios de aceptación del MVP)

1. Un cajero registra y cobra un pedido de cada canal y se emite su comprobante.
2. El pedido llega a las estaciones correctas, y cada cambio de estado queda con hora y responsable.
3. Un pago Yape/Plin registrado en una caja se puede confirmar desde cualquier otra caja, con alerta sonora y visual.
4. Un viaje de delivery se arma, se despacha, se entrega y se cuadra con el motorizado.
5. Si el proveedor de facturación falla, la venta sigue y el comprobante se reenvía solo.
6. Un local no puede ver datos de otro (prueba de aislamiento).
7. El sistema soporta 400 pedidos por día, con diseño para 500.
8. Las pruebas de arquitectura y de contrato pasan en cada cambio.

## 2. Reglas de construcción

Se construye un monolito modular en tres piezas dentro de un solo repositorio, con reglas que las pruebas hacen cumplir. Estas reglas son obligatorias para todos los módulos.

**Piezas**

- API principal: operaciones de las tablets y del panel, reglas de negocio, escritura en base de datos.
- Servicio de tiempo real: empuja cambios a cocina, caja y bandeja de pagos.
- Trabajador en segundo plano: envío de comprobantes con reintentos, impresión, procesamiento de eventos y tareas programadas.

**Stack**

- TypeScript sobre Node.js 26 LTS, un repositorio, contratos de API tipados.
- Cliente: React/Next.js como PWA instalable en tablets y PC.
- PostgreSQL 18 con seguridad por filas (RLS) por local.
- Google Cloud en São Paulo: Cloud Run, Cloud SQL, Pub/Sub, Secret Manager; infraestructura con Terraform.
- Identity Platform para inicio de sesión, 2FA y sesiones. Roles y permisos propios, validados siempre en el servidor.

**Las seis reglas**

1. Cada módulo es dueño de sus tablas.
2. Los módulos se hablan solo por contratos públicos tipados o eventos.
3. No hay consultas entre módulos; los datos necesarios se copian al vender (precio, nombre, dirección del delivery).
4. Los eventos llevan id del local, id único, fecha-hora y versión; entrega confiable y consumidores idempotentes.
5. Hay pruebas de contrato entre módulos.
6. Las migraciones son por módulo.

Una prueba de arquitectura debe fallar el build si se rompe cualquiera de las reglas 1 a 3.

**Principios transversales**

- El local es el límite de aislamiento; todo registro de negocio pertenece a un local.
- Todo cambio genera un evento inmutable con fecha-hora y responsable.
- Lo que varía entre restaurantes es un parámetro (ver sección 13), no código.
- Los planes activan módulos y límites, validados en el servidor.
- Las integraciones externas (facturación, impresión, WhatsApp, pasarelas) van detrás de puertos intercambiables.
- Sin datos personales en eventos ni analítica: solo un seudónimo del cliente.
- Hay que dejar el camino para una futura API de pedidos con claves por local y protección contra duplicados.

## 3. Identidad, roles y planes

Este módulo decide quién puede entrar, a qué local pertenece y qué puede hacer. Es la base de todos los demás.

**Qué maneja**

- Cuenta (contrato) y local (sede). En el MVP una cuenta tiene un local, pero el modelo ya separa ambos.
- Datos del local: nombre, RUC y razón social, dirección, tipo de restaurante (para el impuesto), zona horaria.
- Usuarios: nombre, correo, rol, estado (activo/inactivo), PIN.
- Roles y permisos: cada permiso es una acción concreta (por ejemplo cobrar, cancelar pedido, aplicar descuento, ver reportes).
- Plan de la cuenta y los módulos y límites que activa.
- Dispositivos autorizados para el cambio rápido por PIN.

**Reglas**

1. El inicio de sesión, el 2FA y las sesiones los resuelve Identity Platform; el sistema no guarda contraseñas.
2. Cada solicitud lleva usuario y local; el servidor verifica el permiso antes de ejecutar, aunque la interfaz oculte el botón.
3. Hay roles iniciales (dueño, administrador, encargado, cajero, mozo, cocinero, despachador, motorizado) que el administrador puede editar o duplicar, y puede crear roles nuevos (por ejemplo "portero").
4. El PIN permite cambiar de usuario solo en dispositivos que un administrador autorizó. Tras varios intentos fallidos se bloquea (número configurable).
5. Las acciones sensibles piden el PIN de un usuario con permiso para autorizarlas, y el evento guarda a ambos usuarios.
6. Un plan define qué módulos están activos y los límites (usuarios, estaciones). Si un módulo está apagado, sus operaciones se rechazan en el servidor.
7. Desactivar un usuario conserva su historial; nunca se borra.
8. Todo cambio de usuario, rol, permiso o plan genera un evento.

**Pantallas mínimas**

- Inicio de sesión y cambio rápido por PIN.
- Administración de usuarios, roles y permisos.
- Datos del local y dispositivos autorizados.

**Pruebas** (en la API, con base real)

- Un usuario sin permiso recibe rechazo en cada operación protegida.
- Un usuario de un local no puede leer ni escribir datos de otro.
- Un módulo apagado por plan rechaza sus operaciones.
- El PIN bloquea tras los intentos configurados y registra el evento.

**Parámetros**: intentos de PIN, largo del PIN, tiempo de inactividad antes de pedir PIN, roles iniciales y sus permisos (ver sección 13).

## 4. Carta

La carta es el catálogo de lo que el local vende. Se edita en el panel y se usa en caja, cocina y facturación.

**Qué maneja**

- Categorías (por ejemplo pollos, parrillas, bebidas) con orden de aparición.
- Productos: nombre, descripción corta, foto opcional, precio, categoría, estado (activo, agotado, oculto), estación de preparación.
- Variantes y opciones: tamaño (1/4, 1/2, entero), cremas, tipo de bebida, con diferencia de precio si corresponde.
- Acompañamientos (papas, ensalada) que siguen la estación del producto principal, salvo que se vendan solos.
- Combos: producto compuesto por componentes; cada componente puede ir a una estación distinta.
- Afectación al IGV de cada producto.

**Reglas**

1. La carta es de un local. No hay carta compartida entre sedes en el MVP.
2. Cambiar un precio no altera pedidos ya hechos: el pedido guarda una copia del nombre, precio y afectación al momento de vender.
3. Un producto agotado no se puede agregar, salvo venta forzada con PIN de encargado (ver Cocina).
4. Un combo se descompone al enviarlo a cocina: cada componente va a la estación que le corresponde.
5. La tabla de ruteo asigna estación por producto o por categoría; la regla del producto gana sobre la de la categoría.
6. Se puede importar y exportar la carta en un archivo (CSV); la importación valida y muestra errores por fila antes de aplicar.
7. Todo cambio de carta genera un evento con valor anterior y nuevo.

**Pantallas mínimas**

- Editor de carta (categorías, productos, variantes, combos).
- Vista de la carta en caja: botones grandes, buscador y favoritos, pensada para tablet.
- Importar y exportar.

**Pruebas**

- Cambiar un precio no modifica una venta anterior.
- Un producto agotado se rechaza sin PIN y se acepta con PIN de encargado.
- Un combo genera las líneas correctas por estación.
- La importación con errores no aplica nada parcial.

## 5. Pedidos (POS)

Es el corazón de la caja: arma el pedido, aplica descuentos, lo envía a cocina y lo lleva hasta el cobro y la entrega. Soporta tres canales: salón, para llevar y delivery.

**Qué maneja**

- Pedido: número correlativo por local y día, canal, mesa (salón), cliente opcional, líneas, notas, totales, estado, usuario que lo tomó.
- Línea: producto con variantes elegidas, cantidad, precio copiado, nombre copiado, estación, nota.
- Descuentos y cupones aplicados, con su motivo y monto.
- Datos de entrega (delivery): dirección, referencia, zona, teléfono, costo de envío.

**Estados del pedido**

| Estado | Significa | Pasa a |
|---|---|---|
| Borrador | Se está armando en caja | Enviado, Cancelado |
| Enviado | Confirmado; llega a las estaciones según el parámetro "cuándo pasa a cocina" | En preparación, Cancelado |
| En preparación | Al menos una estación lo trabaja | Listo, Cancelado |
| Listo | Todas las estaciones terminaron | Entregado, En ruta (delivery) |
| En ruta | Salió en un viaje (solo delivery) | Entregado |
| Entregado | Llegó al cliente o a la mesa | Cerrado |
| Cerrado | Pagado y facturado | (final) |
| Cancelado | Anulado con motivo | (final) |

El pago es independiente del estado de preparación: un pedido puede estar sin pagar, parcialmente pagado, pagado o pendiente de cobro contra entrega.

**Reglas**

1. Modo de pago (parámetro por canal): "pagar al ordenar" exige cobrar antes de enviar; "ordenar y pagar después" envía primero y cobra al final.
2. "Cuándo pasa a cocina" (parámetro): al ordenar, al pagar o manual.
3. Cancelar y editar: la regla depende del estado y es configurable (permitido o no, PIN requerido, motivo obligatorio, porcentaje retenido). Antes de cocina se permite libremente; después, según la configuración.
4. Toda edición posterior al envío crea una nueva versión de las líneas y avisa a las estaciones afectadas; nada se borra.
5. Descuentos y cupones: un motor de reglas evalúa condiciones (producto, categoría, monto, día, hora, cliente, canal). Con varias reglas aplicables se usa el modo de acumulación: el mejor solo (por defecto), sumar o en cascada. El descuento por registrar DNI es una regla más, con porcentaje configurable.
6. Cliente opcional: se busca por documento o teléfono; si no existe, se puede crear en el momento (ver CRM). Una venta sin cliente es válida.
7. Delivery: exige dirección, zona y teléfono; el costo de envío sale de la zona.
8. Cada línea y total se calcula en el servidor; el cliente solo muestra.
9. Cada cambio de estado, edición, descuento o cancelación genera un evento con responsable y hora.
10. Crear un pedido con la misma clave de idempotencia dos veces devuelve el mismo pedido, sin duplicar.

**Pantallas mínimas**

- Caja: carta, pedido en curso, cliente, descuentos, enviar y cobrar.
- Lista de pedidos del día con filtros por canal, estado y pago.
- Detalle del pedido con historial de cambios.

**Pruebas**

- Cada combinación de modo de pago y momento de envío a cocina se comporta según el parámetro.
- Una cancelación sin PIN falla donde la regla lo exige.
- Los modos de acumulación dan el total esperado con dos y tres reglas.
- Un pedido duplicado por reenvío se detecta.

## 6. Pagos

Registra cómo se cobra cada pedido, concilia lo cobrado y resuelve el problema de los Yape/Plin que llegan a una cuenta pero se registran en varias cajas.

**Medios de pago del MVP**

| Medio | Cómo funciona |
|---|---|
| Efectivo | Se registra el monto recibido y el vuelto |
| Tarjeta | Se cobra en el POS externo; la caja registra el pago manualmente (monto, y número de operación opcional) |
| Transferencia | Se registra y queda por confirmar |
| Yape / Plin | Se registra y queda por confirmar; la cuenta es compartida por todas las cajas |

**Bandeja "Pagos por confirmar"**

1. Cuando una caja registra un pago Yape/Plin o transferencia, el pago entra en estado "por confirmar" con monto, caja, pedido y hora.
2. La bandeja se ve en todas las cajas del local en tiempo real.
3. Cuando llega el dinero a la cuenta, cualquier cajero con permiso confirma el pago que corresponde a ese monto (o lo rechaza con motivo).
4. Al confirmarse, la caja que lo registró recibe aviso sonoro y visual grande. El cajero activa el sonido una vez al inicio del turno (por restricción del navegador).
5. Un pedido no se cierra mientras tenga un pago por confirmar, salvo que el parámetro permita cerrarlo y dejarlo pendiente.
6. Si el monto coincide con varios pagos por confirmar, la bandeja muestra todos y exige elegir uno. Nada se confirma solo.
7. Cada caja puede tener un QR propio opcional para distinguir a quién se pagó.

**Pagos mixtos y contra entrega**

- Un pedido admite varios pagos de distintos medios hasta cubrir el total.
- En delivery el cobro es contra entrega: el pedido queda "pendiente de cobro contra entrega" y el motorista cobra en efectivo, con POS externo, Yape o transferencia.
- El cuadre del motorizado ocurre al cerrar el viaje (ver Delivery).

**Caja y turnos**

- Apertura de caja con monto inicial y cierre con arqueo: esperado según el sistema contra contado, con diferencia por medio de pago.
- Un cajero tiene su propia caja abierta; los movimientos quedan con el responsable.
- Devoluciones: se registran con motivo y PIN, generan nota de crédito si ya hay comprobante.

**Reglas**

1. El monto de los pagos de un pedido no puede superar el total salvo en efectivo (con vuelto).
2. Toda confirmación, rechazo o devolución genera un evento con responsable y hora.
3. Los pagos automáticos (pasarela) quedan fuera del MVP, pero el modelo de pago debe permitir un estado "confirmado por sistema" para agregarlos después.

**Pruebas**

- Un pago Yape registrado en la caja A se confirma desde la caja B y A recibe el aviso.
- Dos pagos del mismo monto obligan a elegir.
- El arqueo de cierre cuadra con la suma de pagos registrados.
- Un pedido con pago por confirmar respeta el parámetro de cierre.

## 7. Cocina (KDS)

Cada estación tiene su pantalla con los ítems que le tocan, sus tiempos y su responsable. **Todo el ruteo es paramétrico y editable por el encargado — nunca una regla fija en código.** El piloto (Las Nieves) usa tres estaciones de producción (horno, cocina, **zona de freidoras**) más despacho, caja, salón y motorizado como áreas no productivas; cada local define las suyas y puede cambiarlas.

**Aclarado por el dueño (2026-12-22), reemplaza la suposición anterior de "los acompañamientos siempre siguen al producto principal":**

- La tabla de ruteo no es solo "producto o categoría → estación": también puede depender del **canal** (salón / llevar / delivery) y de si la línea es un **acompañamiento** (no solo el producto principal). Ejemplos reales del piloto:
  - Pollo (entero, ½, ¼, ⅛) → horno. Su acompañamiento de papa (cantidad implícita por el producto, nunca elegida por el cliente) → **zona de freidoras**, no horno, aunque se vendan juntos en la misma línea — un acompañamiento puede tener una estación propia, distinta de la de su producto principal; "sigue al principal" es solo el valor por defecto, editable.
  - Aguadito, salchipapa, salchihígado, nuggets → cocina.
  - Ensalada: **por canal** — salón → cocina; para llevar/delivery → despacho.
  - Gaseosa: **por canal** — salón → un panel de atención de mozos (estación no productiva, distinta de despacho); para llevar/delivery → despacho.
  - Adicional de papa frita → cocina (misma estación que su producto, en este caso).
  - Por escasez de papa (Fenómeno del Niño), algunos locales cambian el acompañamiento a camote frito — la receta/acompañamiento de un producto debe poder editarse (sustituir un acompañamiento por otro), no solo su estación.
- Conclusión de diseño: la tabla de ruteo necesita, por cada línea a rutear, resolver con (producto, categoría, acompañamiento vs. principal, canal) → estación, con el encargado pudiendo editar cualquier combinación desde su pantalla de configuración. No modelar esto como "producto o categoría → estación" a secas quedaría corto frente a casos reales ya confirmados.

**Qué maneja**

- Estaciones por local: nombre, orden, si es estación de despacho, si es una estación "no productiva" (ej. panel de atención de mozos) además de las de producción.
- Tabla de ruteo editable: por producto, por categoría, por acompañamiento (independiente de su producto principal) y por canal — la regla más específica gana.
- Tarea de estación: líneas de un pedido que le corresponden, con estado.
- Estados: nuevo, en preparación, listo. Cada cambio guarda hora y PIN del responsable.
- Incidencias con motivo de un catálogo editable.
- Disponibilidad: "quedan N" y "agotado" avisados desde la estación.

**Reglas**

1. Al enviarse el pedido (según el parámetro), se crea una tarea por estación con sus líneas. Un combo se divide por componente; cada componente y cada acompañamiento resuelve su propia estación contra la tabla de ruteo (producto, categoría, canal) — "sigue al producto principal" es el valor por defecto si no hay una regla más específica, no una regla fija.
2. La estación cambia el estado con su PIN. Se guarda hora de inicio, hora de término y responsable.
3. Colores por tiempo transcurrido: verde, amarillo, rojo, con umbrales configurables por estación.
4. Aviso "pedido completo": cuando todas las estaciones marcan listo, la estación de despacho recibe un aviso.
5. Despacho recibe los pedidos de delivery y para llevar; salón puede ir directo o por despacho (parámetro por canal). Esto aplica por línea, no solo por pedido completo (ver ejemplos de ensalada y gaseosa arriba).
6. Si se edita o cancela un pedido, las estaciones afectadas ven el cambio resaltado; una tarea ya lista se marca como modificada, no se borra.
7. Una estación puede marcar "quedan N" o "agotado" de un producto; la caja lo ve de inmediato. Vender un agotado exige PIN de encargado (venta forzada) y queda registrado.
8. Registrar una incidencia (error, demora, devolución) pide motivo del catálogo y puede vincularse a un pedido y a una línea.
9. Todo cambio genera un evento; los tiempos por estación alimentan el resumen y la analítica futura.

**Pantallas mínimas**

- Pantalla de estación: tarjetas por pedido con tiempo y color, botones grandes de estado.
- Configuración de estaciones y de la tabla de ruteo (producto/categoría/acompañamiento × canal → estación), editable por el encargado.
- Catálogo de motivos de incidencia.

**Pruebas**

- Un combo genera tareas en las estaciones correctas, incluyendo un acompañamiento con estación propia distinta de su producto principal.
- Un acompañamiento sin regla propia sigue a su producto principal por defecto; vendido solo, usa su propia estación.
- El mismo producto rutea a una estación distinta según el canal (ej. ensalada salón vs. para llevar).
- El aviso de pedido completo aparece solo cuando todas las estaciones terminaron.
- Una venta forzada sin PIN de encargado se rechaza.
- Los umbrales de color cambian con la configuración.

## 8. Impresión

Imprime el ticket de venta, el comprobante y los tickets de cocina en una impresora térmica USB, en formato compacto.

**Qué maneja**

- Plantillas: ticket de venta (pre-cuenta), boleta/factura, ticket de cocina por estación, ticket de viaje de delivery.
- Cola de impresión con estado: pendiente, impreso, error.
- Configuración del local: ancho de papel (58 u 80 mm), nombre y logo opcional, pie de ticket.

**Reglas**

1. Formato ESC/POS compacto, sin márgenes innecesarios, pensado para gastar poco papel.
2. La impresión se hace por un agente local de impresión instalado en la PC del local. Si no está disponible, se usa WebUSB (Chrome/Edge) como alternativa.
3. El sistema nunca bloquea una venta por un fallo de impresión; el trabajo queda en cola con error y se puede reimprimir.
4. El ticket de un comprobante electrónico incluye los datos que exige SUNAT y el código QR del comprobante.
5. El ticket de cocina muestra número de pedido, canal, mesa, hora, ítems de esa estación y notas.
6. Una reimpresión queda registrada con responsable.
7. El ticket puede incluir un QR para que el cliente registre sus datos y consentimiento (ver CRM).
8. El MVP usa una sola impresora USB por local.

**Pantallas mínimas**

- Configuración de impresión y prueba de impresión.
- Cola de impresión con reimprimir.

**Pruebas**

- Una impresora simulada recibe los bytes esperados para cada plantilla en 58 y 80 mm.
- Un fallo de impresión no impide cerrar la venta y deja el trabajo en error.
- La reimpresión genera un evento.

## 9. Facturación SUNAT

Emite boleta, factura, nota de crédito y anulación a través de un proveedor autorizado (PSE/OSE). Se empieza con Nubefact, detrás de una capa que permite cambiar de proveedor sin tocar el resto del sistema.

**Qué maneja**

- Comprobante: tipo, serie, correlativo, fecha, cliente, líneas con copia del pedido, bases, IGV, IPM, total, estado, respuesta del proveedor, enlace al PDF y XML.
- Series por local y por tipo de documento.
- Credenciales del proveedor por restaurante, guardadas cifradas.
- Configuración tributaria: tipo de restaurante y tasas por fecha.

**Estados del comprobante**

| Estado | Significa |
|---|---|
| Pendiente | Creado en el sistema; aún no enviado o enviado sin respuesta |
| Aceptado | El proveedor y SUNAT lo aceptaron |
| Rechazado | Con error; requiere corrección |
| Anulado | Dado de baja mediante el proceso correspondiente |

**Reglas**

1. El correlativo lo controla el sistema: sin saltos ni duplicados, asignado en una transacción.
2. Se emite boleta por defecto y factura si el cliente da RUC. En una boleta mayor a S/ 700 (total con IGV) es obligatorio el documento del cliente.
3. Para el restaurante MYPE de la configuración inicial, la tasa combinada es 10,5 % en 2026 (IGV 8 % + IPM 2,5 %), 12 % en 2027 y 18 % desde 2028. Las tasas se guardan por restaurante y fecha y se aplican según la fecha del comprobante.
4. Si el proveedor o SUNAT no responden, la venta continúa; el comprobante queda pendiente y el trabajador en segundo plano reintenta con espera creciente. La interfaz muestra los pendientes.
5. Los datos del comprobante se copian del pedido; cambios posteriores del pedido o de la carta no los afectan.
6. Una devolución o error de monto se corrige con nota de crédito; la anulación sigue el proceso del proveedor y exige PIN y motivo.
7. Cada envío, respuesta y reintento genera un evento. Las respuestas del proveedor se guardan completas.
8. Cada local puede tener su propio RUC y credenciales.
9. La homologación con el proveedor se hace aparte; durante el desarrollo se usa el entorno de pruebas del proveedor o un doble.

**Pantallas mínimas**

- Configuración de facturación (RUC, series, credenciales, tasas).
- Lista de comprobantes con estado, reintento manual y descarga de PDF/XML.

**Pruebas** (con un doble del proveedor)

- Con el proveedor caído, la venta se cierra y el comprobante se reenvía al volver.
- Dos emisiones simultáneas nunca repiten correlativo.
- Una boleta sobre S/ 700 sin documento se rechaza.
- Las tasas cambian correctamente en el cambio de año.

## 10. CRM básico

Guarda quién compra, qué compra y qué autorizó, para dar descuentos y, más adelante, hacer ofertas y análisis. Es el único módulo que guarda datos personales completos.

**Qué maneja**

- Cliente: tipo de documento (DNI, CE, pasaporte, RUC o sin documento), número, nombre, teléfono, correo opcional, direcciones con referencia.
- Identificador seudónimo del cliente, generado por el sistema, que es lo único que viaja en eventos y analítica.
- Consentimiento: dos fines separados (descuentos e historial; ofertas por WhatsApp), con fecha, forma de captación y quién lo registró.
- Historial de compras (copia resumida de los pedidos) y métricas: número de pedidos, gasto total, ticket promedio, última compra.
- Segmentos simples: top, nuevos y dormidos, con umbrales configurables.

**Reglas**

1. El teléfono es la llave para CRM y WhatsApp; el documento es el identificador principal para descuentos y facturación. Se acepta sin documento.
2. Se puede buscar por documento, teléfono o nombre desde la caja y crear al cliente en el momento.
3. El cajero registra el consentimiento con un interruptor verbal ("¿autoriza usar sus datos para descuentos y promociones?"), o el cliente lo registra por QR (cartel o ticket) o en una tablet. Cada autorización guarda fecha y forma.
4. Sin consentimiento para el primer fin, el sistema no aplica el descuento por DNI ni guarda historial vinculado al cliente.
5. Sin consentimiento para el segundo fin, no se incluye al cliente en envíos de ofertas (módulo posterior).
6. El cliente puede pedir ver, corregir o eliminar sus datos; eliminar sustituye sus datos personales por un valor anónimo, sin tocar las ventas ni los comprobantes ya emitidos.
7. Los eventos y la analítica llevan solo el seudónimo, nunca nombre, documento, teléfono, correo ni dirección.
8. La dirección del delivery se copia al pedido; el pedido no depende del CRM para entregarse.
9. Toda creación, cambio, consentimiento o eliminación genera un evento.

**Pantallas mínimas**

- Búsqueda y alta rápida de cliente en caja.
- Ficha del cliente con historial y métricas.
- Formulario público de registro por QR.
- Lista por segmentos.

**Pruebas**

- Sin consentimiento no se aplica el descuento por DNI.
- Un evento nunca contiene datos personales (prueba que inspecciona los eventos emitidos).
- Eliminar un cliente conserva las ventas y comprobantes.
- La búsqueda por teléfono, documento y nombre devuelve al mismo cliente.

## 11. Delivery básico

Organiza las entregas en viajes con un motorista, controla sus tiempos y cuadra lo cobrado contra entrega. La asignación es manual en el MVP.

**Qué maneja**

- Zonas con nombre, definidas por el administrador, con costo de envío y tiempo estimado.
- Motoristas: usuarios con rol motorizado y estado libre, en ruta o descanso.
- Viaje: motorista, pedidos incluidos, orden de entrega, hora de salida, hora de cada entrega, hora de retorno, estado.
- Cobro contra entrega por pedido y cuadre del viaje.

**Estados del viaje**

| Estado | Significa |
|---|---|
| Armado | El despachador agrupa pedidos listos |
| En ruta | El motorista salió; los pedidos pasan a "en ruta" |
| Retornado | El motorista volvió; falta cuadrar |
| Cuadrado | Se concilió lo cobrado |

**Reglas**

1. El despachador crea un viaje, elige un motorista libre y agrega pedidos delivery en estado listo. Un pedido va en un solo viaje a la vez.
2. Al salir, el motorista pasa a "en ruta" y cada pedido del viaje a "en ruta", con hora.
3. Cada entrega se marca con hora. Una entrega fallida registra motivo y el pedido vuelve a "listo" o se cancela según la regla del local.
4. Al retornar, el motorista pasa a libre (o descanso si se marca).
5. Cuadre: por viaje, el sistema calcula lo que el motorista debe entregar por cada medio de cobro contra entrega (efectivo, tarjeta con POS externo, Yape, transferencia), el encargado registra lo recibido y se guarda la diferencia con motivo. El viaje no queda cuadrado sin esta conciliación.
6. Los pagos Yape o transferencia hechos al motorista pasan por la bandeja de pagos por confirmar.
7. Los datos del viaje (tiempos por tramo, zona, motorista) quedan para analítica.
8. Todo cambio genera un evento con responsable y hora.
9. El camino queda abierto para la asignación sugerida, el GPS y la optimización de rutas, que no se incluyen.

**Pantallas mínimas**

- Tablero de delivery: pedidos listos, motoristas y su estado, viajes en curso.
- Armar viaje y registrar entregas.
- Cuadre del viaje.
- Administración de zonas.

**Pruebas**

- Un pedido no puede estar en dos viajes activos.
- Un motorista en ruta no se puede asignar a un viaje nuevo.
- El cuadre calcula bien con pagos mixtos y registra diferencias.
- Una entrega fallida respeta la regla configurada.

## 12. Reclamos internos y resumen diario

Dos piezas pequeñas que cierran el MVP: un registro interno de reclamos y un resumen diario del negocio. No hay libro de reclamaciones virtual.

**Reclamos internos**

- Datos: fecha, canal, tipo, motivo (catálogo editable), pedido vinculado opcional, monto afectado, estado (abierto, en revisión, resuelto), responsable, nota de resolución.
- Se registran desde caja o desde el detalle de un pedido.
- El reclamo puede originar una devolución o descuento, que sigue las reglas de pedidos y pagos.
- Todo cambio genera un evento; en la analítica solo viaja el seudónimo del cliente.

**Resumen diario**

- Una pantalla (y consulta de la API) con el día elegido: ventas totales y por canal, por medio de pago, número de pedidos, ticket promedio, descuentos otorgados, cancelaciones y su motivo, productos más vendidos, tiempo promedio por estación, entregas de delivery y tiempo promedio de viaje, reclamos e incidencias, comprobantes pendientes o rechazados.
- Se calcula a partir de los eventos y datos del día, y se puede exportar a CSV.
- Los tableros avanzados y la analítica con predicciones no entran en el MVP; lo importante es que los datos queden limpios desde el primer día.

**Pruebas**

- Los totales del resumen coinciden con la suma de pedidos y pagos del día.
- El resumen de un local no incluye datos de otro.
- Un reclamo vinculado a un pedido aparece en el detalle de ese pedido.

## 13. Parámetros a llenar

Estos son todos los valores que el sistema deja configurables. La columna "Tu valor" está vacía para que la llenes; "Por defecto" es lo que Claude Code debe usar si no pones nada. Claude Code debe guardarlos como configuración por local, nunca fijos en el código.

| Parámetro | Módulo | Qué controla | Valores posibles | Por defecto | Tu valor |
|---|---|---|---|---|---|
| Nombre y RUC del local | Identidad | Datos del emisor | Texto | — |  |
| Razón social y dirección fiscal | Identidad | Datos del comprobante | Texto | — |  |
| Zona horaria | Identidad | Fechas y cortes del día | Zona IANA | America/Lima |  |
| Intentos de PIN antes de bloquear | Identidad | Seguridad del PIN | Número | 5 |  |
| Largo del PIN | Identidad | Seguridad del PIN | Número de dígitos | 4 |  |
| Inactividad antes de pedir PIN | Identidad | Seguridad en caja | Minutos | 5 |  |
| Roles iniciales y permisos | Identidad | Qué puede hacer cada rol | Lista de roles y acciones | Los 8 roles de la sección 3 |  |
| Modo de pago por canal | Pedidos | Cuándo se cobra | Pagar al ordenar / ordenar y pagar después | Salón: después; llevar: al ordenar; delivery: contra entrega |  |
| Cuándo pasa a cocina | Pedidos | Momento de envío a estaciones | Al ordenar / al pagar / manual | Al ordenar |  |
| Cancelar por estado | Pedidos | Permitido, PIN, motivo, % retenido | Por cada estado | Antes de cocina: libre; después: PIN y motivo; % retenido 0 |  |
| Editar por estado | Pedidos | Permitido, PIN, aviso a cocina | Por cada estado | Igual que cancelar |  |
| Acumulación de descuentos | Pedidos | Cómo se combinan reglas | Mejor solo / sumar / cascada | Mejor solo |  |
| Descuento por registrar DNI | Pedidos y CRM | Porcentaje de descuento | 0 a 100 % | 5 % |  |
| Cupones y promociones iniciales | Pedidos | Reglas de descuento | Lista | Ninguno |  |
| Productos de la carta | Carta | Catálogo inicial | Archivo CSV | — |  |
| Estación por producto o categoría | Carta y Cocina | Tabla de ruteo | Estación | Horno, cocina o despacho según el producto |  |
| Estaciones del local | Cocina | Pantallas de preparación | Lista con nombre y orden | Horno, cocina, despacho |  |
| Destino de salón | Cocina | Directo a estación o por despacho | Directo / por despacho | Directo |  |
| Umbrales de color por estación | Cocina | Verde, amarillo, rojo | Minutos | 5 / 10 |  |
| Catálogo de motivos de incidencia | Cocina | Motivos al registrar problemas | Lista | Error de preparación, demora, producto agotado, devolución |  |
| Catálogo de motivos de cancelación | Pedidos | Motivos al cancelar | Lista | Cliente desiste, error de caja, demora, otro |  |
| Medios de pago habilitados | Pagos | Qué se puede cobrar | Efectivo, tarjeta, transferencia, Yape/Plin | Todos |  |
| QR de pago por caja | Pagos | Distinguir a quién se pagó | Activado / desactivado | Desactivado |  |
| Cerrar pedido con pago por confirmar | Pagos | Si se permite | Sí / no | No |  |
| Monto inicial de caja | Pagos | Apertura de turno | Soles | 0 |  |
| Ancho de papel | Impresión | Formato del ticket | 58 mm / 80 mm | 80 mm |  |
| Pie de ticket y logo | Impresión | Texto final del ticket | Texto / imagen | Vacío |  |
| Proveedor de facturación y credenciales | Facturación | PSE/OSE y acceso | Nubefact y claves | Nubefact |  |
| Series de comprobantes | Facturación | Boleta, factura, nota de crédito | Texto de 4 caracteres | — |  |
| Tipo de restaurante y tasas por fecha | Facturación | IGV e IPM | Porcentajes con fecha | MYPE: 10,5 % en 2026, 12 % en 2027, 18 % desde 2028 |  |
| Monto que exige documento en boleta | Facturación | Límite SUNAT | Soles | 700 |  |
| Reintentos de envío | Facturación | Cuántas veces y cada cuánto | Número y minutos | 10 reintentos, espera creciente |  |
| Umbrales de segmentos | CRM | Top, nuevos, dormidos | Números y días | Nuevos: 30 días; dormidos: 60 días sin comprar; top: 10 % de mayor gasto |  |
| Textos de consentimiento | CRM | Lo que ve el cliente | Texto | Dos fines: descuentos e historial, y ofertas por WhatsApp |  |
| Zonas de delivery | Delivery | Nombre, costo, tiempo | Lista | — |  |
| Entrega fallida | Delivery | Qué pasa con el pedido | Vuelve a listo / cancelar | Vuelve a listo |  |
| Catálogo de motivos de reclamo | Reclamos | Motivos al registrar | Lista | Demora, producto en mal estado, error de pedido, atención, otro |  |

Los valores por defecto son una propuesta mía; cámbialos libremente. Los que dicen "—" no tienen valor sensato por defecto y los debes aportar tú.

## 14. Orden de construcción, pruebas y criterios de aceptación

Se construye en este orden porque cada paso depende del anterior. Claude Code debe dividir cada paso en tickets pequeños, cada uno con sus pruebas, y entregar cada paso funcionando antes de seguir.

**Orden**

1. Base del proyecto: repositorio único, las tres piezas, base de datos con seguridad por filas, infraestructura como código, integración continua y las pruebas de arquitectura.
2. Identidad, roles y planes.
3. Registro de eventos (transversal, desde aquí todo lo usa).
4. Carta.
5. Pedidos, con descuentos y cupones.
6. Pagos y caja, incluida la bandeja de pagos por confirmar con alerta.
7. Cocina por estaciones.
8. Impresión.
9. Facturación SUNAT.
10. CRM básico y consentimiento.
11. Delivery básico y cuadre.
12. Reclamos internos y resumen diario.
13. Pruebas de carga y homologación con el proveedor de facturación.

**Estrategia de pruebas**

- Punto 1: la API de la aplicación (HTTP y tiempo real) contra un PostgreSQL real, sin base de datos simulada.
- Punto 2: los puertos de terceros (facturación, impresora, WhatsApp, pasarelas) se sustituyen por dobles que también simulan fallos y demoras.
- Prueba de arquitectura que verifica las reglas 1 a 3.
- Pruebas de contrato entre módulos para eventos y contratos públicos.
- Pruebas de aislamiento entre locales.
- Prueba de carga con 400 pedidos al día y picos de almuerzo y cena, diseñando para 500.
- Pocas pruebas de interfaz de extremo a extremo, solo para cobro y cocina.
- Cada historia de usuario debe poder verificarse en uno de los puntos anteriores.

**Definición de terminado para cada ticket**

- Cumple lo descrito y tiene pruebas que pasan.
- No rompe las pruebas de arquitectura ni de contrato.
- Genera los eventos correspondientes.
- Todo valor variable se lee de la configuración.
- Incluye migraciones del módulo.

**Etiquetas de triaje para los tickets**: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix.

**Para empezar con Claude Code**: pásale este documento junto con el del proyecto completo, conecta GitHub y pídele que cree el archivo CLAUDE.md con las seis reglas de la sección 2 y después los tickets en el orden de arriba.

