> **Documento de referencia (copia exportada).** Si algo aquí contradice `docs/00-decisiones-que-prevalecen.md`, **manda ese archivo**. Ver sus erratas.

# Arquitectura del sistema — POS + CRM para restaurantes

2026-11-01 · Frey Mauricio Enciso Quichca

Este documento define cómo se construye el sistema: sus piezas, sus fronteras, cómo se hablan y dónde corren. Es la base para que Claude Code arme el repositorio y los tickets.

## 1. Principios

La arquitectura es un monolito modular desplegado en tres piezas, con fronteras entre módulos que las pruebas hacen cumplir. Busca el orden de los microservicios sin su costo de operación, porque el presupuesto inicial es de ≈US$100 y el equipo es una persona con Claude Code.

1. **El local es la unidad de aislamiento.** Cada registro de negocio pertenece a un local y la base de datos lo hace cumplir, no solo el código.
2. **Un módulo, un dueño de datos.** Ningún módulo lee ni escribe tablas de otro.
3. **Todo lo que pasa es un evento.** Cada cambio queda como registro inmutable con fecha-hora y responsable; los demás módulos reaccionan a eventos, no a consultas.
4. **El servidor decide.** Permisos, precios, totales, planes y reglas se calculan en el servidor; las pantallas solo muestran.
5. **Lo que varía es configuración.** Modo de pago, estaciones, descuentos, impuestos y roles viven en datos por local, no en el código.
6. **Los terceros van detrás de puertos.** Facturación, impresión, WhatsApp y pasarelas se pueden cambiar sin tocar el núcleo.
7. **La venta nunca se detiene.** Si falla un tercero (SUNAT, impresora, proveedor), la venta sigue y el trabajo pendiente se reintenta.
8. **Separar es barato.** Cualquier módulo puede salir a su propio servicio en días o semanas porque ya respeta sus fronteras.

**Alcance de este documento**: cubre el MVP y deja marcados los puntos de extensión para v1.5 y v2 (cuenta del dueño, pagos automáticos, API de pedidos, agente de IA, rutas).

## 2. Mapa de componentes

> [diagrama omitido: mapa de componentes · 3 piezas, 11 módulos, eventos y base]

Las tablets hablan con la API y con el servicio de tiempo real; el trabajador atiende lo que no debe frenar la caja. Los tres comparten el mismo código de módulos y la misma base.

## 3. Módulos y sus fronteras

Cada módulo tiene sus propias tablas, un contrato público tipado para pedirle cosas y una lista de eventos que publica y consume. Si un dato de otro módulo hace falta, se copia al momento de la operación (por ejemplo el precio al vender) o llega por evento; nunca se consulta su tabla.

| Módulo | Es dueño de | Contrato público (ejemplos) | Publica | Consume |
|---|---|---|---|---|
| Identidad | Cuentas, locales, usuarios, roles, permisos, planes, dispositivos autorizados | Verificar permiso; saber si un módulo está activo; validar PIN | usuario.cambiado, rol.cambiado, plan.cambiado | — |
| Carta | Categorías, productos, variantes, combos, precios, estado de disponibilidad | Listar carta; obtener producto con precio vigente | producto.cambiado | disponibilidad.reportada |
| Pedidos | Pedidos, líneas, descuentos y cupones, parámetros de pedido | Crear, editar, cancelar, enviar; calcular totales | pedido.creado, enviado, editado, cancelado, listo, entregado, cerrado | pago.confirmado, estacion.completa, entrega.registrada |
| Pagos | Pagos, bandeja por confirmar, cajas, turnos, arqueos | Registrar, confirmar y rechazar pago; abrir y cerrar caja | pago.registrado, confirmado, rechazado, devolucion.registrada, caja.abierta, caja.cerrada | pedido.cancelado |
| Cocina | Estaciones, tabla de ruteo, tareas por estación, incidencias | Configurar estaciones; marcar estado de tarea; reportar disponibilidad | tarea.creada, iniciada, lista; estacion.completa; disponibilidad.reportada; incidencia.registrada | pedido.enviado, editado, cancelado |
| Impresión | Plantillas, cola de impresión, configuración de papel | Reimprimir; probar impresora | impresion.fallida | pedido.enviado, pedido.cerrado, comprobante.aceptado |
| Facturación | Comprobantes, series, correlativos, credenciales, tasas | Emitir comprobante; reintentar; emitir nota de crédito | comprobante.emitido, aceptado, rechazado, pendiente, anulado, nota_credito.emitida | pedido.cerrado, devolucion.registrada |
| CRM | Clientes, consentimientos, historial resumido, segmentos | Buscar o crear cliente; consultar consentimiento; calcular descuento por documento | cliente.cambiado, consentimiento.cambiado | pedido.cerrado |
| Delivery | Zonas, motoristas y su estado, viajes, cuadre | Armar viaje; registrar entrega; cuadrar viaje | viaje.armado, salido, retornado, cuadrado; entrega.registrada | pedido.listo, pago.confirmado |
| Reclamos | Reclamos y catálogo de motivos | Registrar y resolver reclamo | reclamo.registrado, resuelto | — |
| Analítica | Resumen diario y vistas de lectura | Consultar resumen del día | — | Todos los eventos |

**Piezas transversales** (no son módulos de negocio): el registro de eventos y su entrega confiable, la capa de acceso a la base de datos con aislamiento por local, y el kit de pruebas de contrato.

**Quién pide a quién** (llamadas directas permitidas por contrato): Pedidos pide a Identidad (permisos), a Carta (precio vigente) y a CRM (buscar cliente y calcular descuento por documento); cualquier módulo pide permisos a Identidad. El resto de la coordinación es por eventos.

**Reglas de datos entre módulos**

- Un pedido guarda copia del nombre, precio, afectación al IGV y estación de cada línea al momento de venderse.
- Un comprobante guarda copia de todos los datos del pedido que necesita; no los vuelve a pedir.
- Delivery y Analítica arman sus propias tablas de lectura a partir de eventos.

## 4. Eventos

Los eventos son el sistema nervioso: unen los módulos, alimentan la analítica y dan la trazabilidad completa. Se guardan en una tabla inmutable y se entregan a los módulos interesados con reintentos.

**Formato de un evento**

| Campo | Para qué sirve |
|---|---|
| id único | Evitar procesar dos veces el mismo evento |
| id del local | Aislamiento y enrutamiento |
| tipo y versión | Saber qué pasó y cómo leer el contenido |
| fecha-hora de ocurrencia (con zona) | Orden y tiempos para analítica |
| usuario o sistema responsable | Quién lo hizo; en acciones con PIN, ambos usuarios |
| entidad e id de la entidad | A qué se refiere |
| contenido | Datos relevantes; valor anterior y nuevo si aplica |
| seudónimo de cliente | Única referencia a cliente permitida; nunca datos personales |
| id de correlación | Seguir una operación completa entre módulos |

**Reglas de entrega**

1. **Se escribe en la misma transacción que el cambio.** Un cambio de negocio y su evento se guardan juntos o no se guarda ninguno (patrón de bandeja de salida).
2. **Entrega al menos una vez.** Un trabajador publica los eventos pendientes en Pub/Sub y cada módulo suscrito recibe el suyo.
3. **Consumidores idempotentes.** Cada módulo guarda los ids de eventos que ya procesó; un reenvío no duplica efectos.
4. **Orden por entidad.** Los eventos de un mismo pedido se procesan en orden; entre pedidos distintos no se garantiza.
5. **Versionado.** Cambiar el contenido de un evento exige una versión nueva; los consumidores viejos siguen funcionando hasta migrarse.
6. **Eventos fallidos.** Tras varios reintentos pasan a una cola de errores que se revisa y reprocesa; nunca se descartan.
7. **Sin datos personales.** Una prueba automática inspecciona todos los eventos emitidos y falla si encuentra nombre, documento, teléfono, correo o dirección.

**Catálogo inicial**: los eventos de la tabla de la sección 3. Cada uno se documenta en una ficha con su contenido, versión, productor y consumidores.

**Los eventos también son el historial.** La vista de historial de un pedido, el registro de quién cambió qué y los tiempos por estación salen de esta misma tabla, sin duplicar escrituras.

## 5. Multi-local y datos

Todos los locales comparten una base PostgreSQL 18 y se aislan con seguridad por filas (RLS); un cliente que pague más puede tener su propia base con el mismo código.

**Aislamiento por local**

- Toda tabla de negocio tiene la columna del local y una política de RLS que solo deja ver las filas del local de la sesión.
- Al inicio de cada solicitud la API fija el local de la sesión en la conexión; si no hay local, la base no devuelve nada.
- La aplicación se conecta con un usuario de base de datos sin permiso de saltarse RLS. Solo las migraciones usan un usuario con ese permiso.
- Una prueba automática intenta leer y escribir datos de otro local por cada endpoint y debe fallar.
- La cuenta (contrato) agrupa locales; en el MVP tiene uno, pero el modelo ya los separa para sumar la cuenta del dueño después.

**Un esquema por módulo**

- Cada módulo vive en su propio esquema de la base; solo su usuario de aplicación puede escribir allí.
- Las migraciones son por módulo y se aplican en orden de dependencia.
- Si un módulo sale a su propio servicio, su esquema se mueve a otra base sin cambiar sus tablas.

**Tipos de datos a cuidar**

| Tipo | Regla |
|---|---|
| Dinero | Enteros en céntimos con moneda; nunca decimales flotantes |
| Fechas | Se guarda el instante en UTC y la zona del local para mostrar y cortar el día |
| Identificadores | UUID generados por el sistema; no secuenciales visibles |
| Números de pedido | Correlativo por local y día, separado del id interno |
| Correlativos de comprobantes | Contador por serie, asignado dentro de una transacción con bloqueo |
| Impuestos | Tasa guardada por restaurante y fecha de vigencia; cada línea guarda la tasa aplicada |

**Datos personales y seudónimos**

- Los datos personales viven solo en el esquema de CRM. Cada cliente tiene un seudónimo generado por el sistema.
- Pedidos, eventos y analítica llevan el seudónimo; el nombre, documento y teléfono no salen de CRM.
- La dirección de un delivery se copia al pedido para poder entregar; esa copia no se usa en analítica.
- Borrar un cliente reemplaza sus datos por un valor anónimo y conserva las ventas y comprobantes.

**Base dedicada (opción de pago)**: el mismo código corre apuntando a otra base. La configuración de la cuenta dice qué base usar; el código no cambia.

**Caché**: sin Redis en el MVP. Sesiones de PIN, límites de tasa y bloqueos cortos viven en PostgreSQL o en memoria de la instancia; el fan-out de tiempo real usa Pub/Sub. La verdad siempre está en PostgreSQL.

## 6. Flujo de un pedido de punta a punta

> [diagrama omitido: flujo de un pedido · 6 pasos y sus eventos]

Los módulos casi no se llaman entre sí (solo por los contratos de la sección 3): cada uno guarda su cambio, publica un evento y los demás reaccionan. Así una falla en uno (por ejemplo la impresora) no frena la venta.

## 7. Tiempo real

Las pantallas de cocina, caja y despacho se actualizan al instante sin recargar. El servicio de tiempo real es una pieza aparte que solo empuja avisos; nunca decide ni guarda datos de negocio.

**Cómo funciona**

1. Una pantalla se conecta por WebSocket (con alternativa de eventos del servidor si la red lo bloquea) enviando su sesión.
2. El servicio valida la sesión con Identidad y la une a salas por local y por tipo: estación de cocina, caja, bandeja de pagos, despacho.
3. Cuando un módulo guarda un cambio y publica su evento, el servicio de tiempo real lo recibe de Pub/Sub, lo enruta a las salas que corresponden y la pantalla actualiza su vista.
4. Si hay varias copias del servicio, cada una escucha Pub/Sub y empuja a sus propias conexiones (sin Redis en el MVP).

**Salas y quién escucha**

| Sala | Escucha | Recibe |
|---|---|---|
| Estación (una por estación del local) | Tablet de cocina | Tareas nuevas, cambios, cancelaciones, aviso de pedido completo |
| Cajas del local | Todas las cajas | Disponibilidad (agotados), pedidos listos, cambios de pago |
| Pagos por confirmar | Todas las cajas con permiso | Pago registrado, confirmado o rechazado |
| Despacho | Pantalla de despacho y delivery | Pedidos listos para llevar o delivery, estado de motoristas |

**Alerta de pago confirmado**

- Al confirmarse un pago, la caja que lo registró recibe un evento dirigido; la pantalla muestra una alerta grande y reproduce un sonido.
- Los navegadores exigen una acción del usuario antes de reproducir audio: el cajero activa el sonido una vez al abrir su turno y la pantalla lo recuerda si está apagado.

**Reconexión**: al reconectarse una pantalla pide el estado actual por la API (no depende de haber oído todo) y vuelve a unirse a sus salas. Si no hay conexión, la pantalla lo muestra de forma visible y bloquea acciones que necesiten al servidor.

## 8. Integraciones por puertos

Cada tercero se usa a través de un puerto: una interfaz propia del sistema que dice qué se necesita, sin nombrar al proveedor. Detrás hay un adaptador por proveedor y un doble de pruebas que imita sus respuestas y fallos.

| Puerto | Qué hace | Adaptador inicial | Doble de pruebas simula | Fase |
|---|---|---|---|---|
| Facturación | Emitir, consultar y anular comprobantes | Nubefact | Demora, rechazo, caída total, respuesta duplicada | MVP |
| Impresión | Enviar un trabajo de impresión a la impresora térmica | Agente local de impresión; WebUSB como alternativa | Impresora sin papel, desconectada, lenta | MVP |
| Inicio de sesión | Verificar identidad y 2FA | Identity Platform de Google | Token vencido, usuario deshabilitado | MVP |
| Notificaciones por WhatsApp | Enviar mensajes a clientes con consentimiento | WhatsApp Business (proveedor por elegir) | Mensaje rechazado, límite de envíos | v2 |
| Pedidos por WhatsApp | Recibir pedidos por formulario, texto o audio y entregarlos estructurados al módulo Pedidos | WhatsApp Cloud API de Meta con Flows y un punto de enlace de datos propio | Formulario abandonado, mensaje libre, audio, pedido repetido, ventana de 24 horas vencida | v2 |
| Interpretación de pedidos (IA) | Convertir texto o audio del cliente en un pedido con productos de la carta | Modelo propio entrenado con modismos peruanos, como servicio aparte | Producto inexistente, pedido ambiguo, audio ininteligible, respuesta lenta o caída | v2 |
| Pasarela de pagos | Cobrar y recibir confirmación automática | Culqi u otra | Pago aprobado, rechazado, notificación tardía o repetida | v1.5 |
| Rutas de delivery | Sugerir orden y asignación de viajes | Google Route Optimization u OR-Tools | Sin ruta, tiempo excedido | v2 |
| Almacenamiento de archivos | Guardar PDF y XML de comprobantes, fotos de carta | Cloud Storage | Archivo no disponible | MVP |

**Reglas de los puertos**

1. El núcleo solo conoce la interfaz del puerto; nunca importa código de un proveedor.
2. Las credenciales se guardan cifradas por restaurante y se leen del gestor de secretos al usar el puerto.
3. Cada llamada externa tiene tiempo máximo, reintentos con espera creciente y corte de circuito para no colgar el sistema.
4. Las llamadas se hacen desde el trabajador en segundo plano siempre que se pueda, para que la pantalla de caja no espere a un tercero.
5. Las respuestas del proveedor se guardan completas para auditoría y para depurar.
6. Cambiar de proveedor es escribir un adaptador nuevo que pase las mismas pruebas del puerto.

**Impresión en detalle**: el agente local es un programa pequeño en la PC del local que recibe trabajos del sistema por conexión segura y los envía a la impresora en formato ESC/POS. Si el agente no responde, el trabajo queda en la cola con estado de error y se puede reimprimir desde la pantalla; la venta no se detiene.

**Pedidos por WhatsApp: formulario primero, IA de respaldo**: el canal es un adaptador que entrega pedidos al módulo Pedidos, no un módulo nuevo, así que no cambia la cuenta de piezas ni de módulos.

1. **Camino principal.** El cliente toca «Empezar pedido» y completa un formulario de WhatsApp Flows. La carta, los precios y la disponibilidad salen del módulo Carta a través de un punto de enlace de datos propio, y la dirección se valida (zona y costo de envío) antes de pagar. Al confirmar, WhatsApp entrega un solo mensaje con el pedido completo.
2. **Camino de respaldo.** Si el cliente escribe texto libre, manda un audio o abandona el formulario, la IA interpreta el mensaje y arma el mismo pedido estructurado. Si no lo resuelve, lo pasa a una persona con la conversación a la vista.
3. **Un solo contrato.** Ambos caminos terminan en el comando «crear pedido» del módulo Pedidos, con las mismas validaciones y con el canal «whatsapp». La IA nunca fija precios ni promociones: Pedidos los calcula desde Carta.
4. **Confirmación.** Antes de pagar, el cliente confirma un resumen del pedido, nazca del formulario o de la IA.
5. **Pago.** Para Yape y Plin el cliente ve el número y sube la constancia en el chat; llega a la bandeja «por confirmar» del módulo Pagos y una persona la confirma. La IA no confirma pagos. El pago con tarjeta usa la pasarela (v1.5).
6. **Avisos de estado.** «En cocina» o «en camino» son opcionales y salen por el puerto de notificaciones, porque Meta los cobra.
7. **Ventana de 24 horas.** Fuera de esa ventana solo se puede escribir con plantillas aprobadas; el reintento a un formulario abandonado debe hacerse dentro de ella.

**IA de interpretación**: modelo entrenado con modismos peruanos (tesis de bachillerato; 2.5 % de error en la prueba). Corre como servicio aparte detrás de un puerto, para poder cambiar de modelo sin tocar Pedidos. Se registra cada caso en que el cliente escribe en vez de usar el formulario, para medir y mejorar.

**Costo de Meta (estimado)**: según Quick eat!, Meta da 1,000 mensajes gratis al mes y luego cobra S/ 0.10 por mensaje, pagado con la cuenta de WhatsApp Business del restaurante; con formulario, un pedido es un mensaje. Con unos 2,200 pedidos delivery al mes serían cerca de S/ 120 mensuales si todos entraran por WhatsApp, y más si se activan avisos de estado. Meta puede cambiar las tarifas.

## 9. Despliegue en Google Cloud

> [diagrama omitido: despliegue · Google Cloud São Paulo, 3 servicios y 5 servicios de datos]

Las tres piezas son servicios de Cloud Run que escalan a cero fuera de uso. Los datos viven en servicios gestionados con respaldo automático. Todo se crea con Terraform, tanto en pruebas como en producción.

## 10. Seguridad, identidad y permisos

La identidad la resuelve un servicio gestionado; los permisos, los planes y el aislamiento los resuelve el sistema en el servidor y en la base de datos.

**Identidad y sesión**

- Identity Platform maneja correo y contraseña, 2FA y la emisión de tokens. El sistema no guarda contraseñas.
- Cada token se valida en la API; de él salen el usuario y los locales a los que pertenece.
- **Cambio rápido por PIN**: en un dispositivo autorizado por un administrador, el PIN abre una sesión corta del usuario sin pasar por correo. El PIN se guarda con hash lento y tiene intentos máximos y bloqueo.
- Una sesión de PIN caduca por inactividad o al cerrar turno.

**Autorización (en cada solicitud)**

1. Se identifica al usuario y el local de la solicitud.
2. Se verifica que el plan del local tenga activo el módulo.
3. Se verifica que el rol del usuario tenga el permiso de la acción.
4. Si la acción es sensible (cancelar, editar tras cocina, descuento manual, venta forzada, devolución), se exige el PIN de un usuario con el permiso de autorizar; el evento guarda a ambos.
5. La base de datos aplica RLS como última barrera.

**Permisos**: son acciones con nombre, agrupadas por módulo (por ejemplo cobrar, cancelar pedido, aplicar descuento, ver reportes). Un rol es una lista de permisos. Los roles iniciales son plantillas copiables y editables por local.

**Protección de la plataforma**

| Área | Medida |
|---|---|
| Entrada | HTTPS en todo; límites de tasa en la propia API |
| Secretos | Secret Manager; las credenciales por restaurante se guardan cifradas |
| API de pedidos externa | Clave por local, firmada, con clave de idempotencia para evitar duplicados |
| Auditoría | Tabla de eventos inmutable; los usuarios de aplicación no pueden borrarla ni editarla |
| Datos personales | Solo en el esquema de CRM; el resto trabaja con seudónimos |
| Dependencias | Análisis automático de vulnerabilidades en la integración continua y actualizaciones periódicas |
| Respaldos | Copias automáticas de la base y prueba periódica de restauración |

**Superficie pública**: la API autenticada, el formulario público de registro de cliente por QR (con límites de tasa y sin exponer datos de otros) y el endpoint de la API de pedidos (a futuro). Todo lo demás no es accesible desde internet.

## 11. Operación

La operación se apoya en servicios gestionados de Google Cloud para que una sola persona pueda mantener el sistema.

**Entornos**

| Entorno | Para qué | Datos |
|---|---|---|
| Local de desarrollo | Escribir y probar con una base PostgreSQL real en contenedor | De prueba |
| Pruebas (staging) | Probar cada versión antes de producción, con el proveedor de facturación en modo de pruebas | De prueba |
| Producción | Los locales reales | Reales |

Todo el entorno se crea con Terraform, así que se puede recrear o duplicar sin pasos manuales.

**Entrega continua**

1. Cada cambio pasa por la integración continua: formato, tipos, pruebas de arquitectura, de contrato, de la API y análisis de vulnerabilidades.
2. Si todo pasa, se despliega a pruebas de forma automática.
3. El paso a producción es manual y con un clic; Cloud Run permite volver a la versión anterior al instante.
4. Las migraciones de base de datos son compatibles con la versión anterior (cambios en dos pasos) para no cortar el servicio.

**Observabilidad**

- Registros estructurados con id de correlación, local y módulo en cada línea, sin datos personales.
- Métricas por pieza: latencia de la API, errores, eventos pendientes de publicar, edad del evento más antiguo sin entregar, comprobantes pendientes, trabajos de impresión con error.
- Alertas que avisan a una persona: comprobantes pendientes por mucho tiempo, cola de eventos atascada, errores de la API sobre un límite, base de datos casi llena.
- Trazas distribuidas entre las tres piezas para seguir una operación completa.

**Respaldos y recuperación**

- Copias automáticas diarias de Cloud SQL y recuperación a un punto en el tiempo.
- Prueba de restauración periódica en el entorno de pruebas.
- Como los eventos son inmutables, también sirven para reconstruir vistas de lectura.

**Costos**

- Prueba gratuita de Google Cloud de $300 por 90 días; decidir qué hacer hacia el día 80.
- Alertas de presupuesto en $50 y $100.
- Cloud Run escala a cero fuera de uso, y Cloud SQL es el costo fijo más importante: se eligen en el tamaño mínimo para el MVP.
- Los precios de Cloud SQL y de Nubefact tras la prueba gratuita están por confirmar.
- Los mensajes de WhatsApp los paga el restaurante a Meta (unos S/ 0.10 por pedido tras 1,000 gratis al mes); es un costo del cliente, no de la nube.

**Escala de diseño**: 400 pedidos por día por local con margen hasta 500, con picos de almuerzo y cena. Con ese volumen un solo servicio de API por entorno es suficiente; se escala sumando copias.

## 12. Estructura del repositorio y reglas automáticas

Un solo repositorio con paquetes separados. La forma del repositorio es la que hace visibles y verificables las fronteras entre módulos.

**Organización lógica** (los nombres exactos los define Claude Code al crear el proyecto)

| Zona | Contenido | Puede depender de |
|---|---|---|
| Aplicaciones | La API principal, el servicio de tiempo real, el trabajador, la PWA y el agente local de impresión | Contratos públicos de los módulos y núcleo compartido |
| Módulos de negocio | Un paquete por módulo, con su dominio, sus tablas, sus migraciones, su contrato público y sus eventos | Solo el núcleo compartido y los contratos públicos de otros módulos permitidos |
| Núcleo compartido | Registro de eventos, acceso a base con aislamiento por local, tipos comunes (dinero, fechas, ids), configuración | Nada de negocio |
| Puertos y adaptadores | Una interfaz por tercero, sus adaptadores y sus dobles de prueba | Núcleo compartido |
| Contratos | Tipos de las solicitudes, respuestas y eventos compartidos entre aplicaciones y módulos | Nada |
| Infraestructura | Terraform, pipelines, contenedores | — |
| Pruebas | Pruebas de arquitectura, de contrato, de carga y de interfaz de punta a punta | Todo (solo lectura) |

**Reglas automáticas** (fallan el build)

1. Un módulo no importa código interno de otro, solo su contrato público.
2. Un módulo no consulta tablas de otro esquema (se revisa con análisis de consultas SQL y con permisos de base de datos).
3. Las aplicaciones no saltan los módulos para hablar con la base.
4. Los módulos no importan código de un proveedor externo, solo el puerto.
5. Todo evento publicado tiene ficha, versión y prueba de contrato.
6. Ningún evento contiene campos de datos personales.
7. Toda tabla de negocio tiene columna del local y política de RLS.
8. Toda migración pertenece a un módulo y es compatible con la versión anterior.

**Archivo de reglas para Claude Code**: el repositorio incluye un archivo de instrucciones con las seis reglas obligatorias, el orden de construcción y la definición de terminado de cada ticket, para que el agente no las rompa.

**Tickets**: cada ticket toca un módulo, entrega algo que se puede probar y trae sus pruebas. Un ticket que necesite tocar dos módulos se divide en uno por módulo más uno de contrato.

## 13. Decisiones, alternativas y riesgos técnicos

**Decisiones y por qué**

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| Monolito modular en 3 piezas | Microservicios desde el día 1 | Costo y complejidad de operar para una persona; las reglas permiten separar luego |
| PostgreSQL con RLS por local | Una base por cliente desde el inicio | Menor costo; la base dedicada queda como opción de pago |
| Bandeja de salida con Pub/Sub | Llamadas directas entre módulos | Desacopla, da trazabilidad y permite reintentos sin perder eventos |
| Cloud Run + Cloud SQL | Servidores propios o Kubernetes | Menos mantenimiento; escala a cero fuera de uso |
| TypeScript en todo | Lenguajes distintos por pieza | Un lenguaje, tipos compartidos y mejor ayuda de Claude Code |
| PWA | App nativa | Sin tienda de apps, actualización inmediata; la app nativa se evalúa para GPS |
| Identity Platform | Autenticación propia | Seguridad probada y menos código crítico |
| Confirmación manual de Yape/Plin | Lectura de notificaciones o pasarela desde el inicio | Sin dependencia ni comisión en el MVP; pasarela en v1.5 |
| Facturación por PSE/OSE | Integración directa con SUNAT | Menor riesgo y esfuerzo; capa intercambiable |
| Seudónimos fuera del CRM | Datos personales en todo el sistema | Menor superficie de riesgo y analítica más limpia |
| Formulario (Flows) como camino principal y IA de respaldo | Bot conversacional libre para todo el pedido | El formulario da precio, dirección y pedido validados; la IA cubre solo lo que el formulario no resuelve |

**Riesgos técnicos**

| Riesgo | Efecto | Mitigación |
|---|---|---|
| Sin modo sin conexión | Sin internet el local no puede vender | Aceptado en el MVP; las pantallas lo muestran claro; evaluar modo sin conexión antes del mercado |
| Complejidad de la bandeja de salida | Eventos atascados o duplicados | Monitoreo de la edad del evento más antiguo, consumidores idempotentes, cola de errores |
| Correlativos de comprobantes | Saltos o duplicados | Contador por serie con bloqueo en transacción y prueba de concurrencia |
| Impresión desde el navegador | Compatibilidad entre equipos | Agente local de impresión; WebUSB solo como alternativa |
| Audio bloqueado por el navegador | Alerta de pago sin sonido | Activación al abrir turno y aviso visible si está apagado |
| Costos tras la prueba gratuita | Superar el presupuesto | Alertas, tamaños mínimos, decidir hacia el día 80 |
| Dependencia de Nubefact | Cambio de precio o caída | Puerto intercambiable y reintentos |
| Crecer más de lo previsto | Lentitud | Diseño para 500 pedidos por día y prueba de carga; separar módulos si hace falta |
| PostgreSQL 19 anunciado | Decidir cuándo migrar | Empezar con 18 y evaluar luego |
| Error de la IA al interpretar un pedido | Pedido equivocado, costo o reclamo | Error medido de 2.5 % en la tesis; resumen de confirmación obligatorio; el sistema calcula los precios; revisión de los casos con error |
| Dependencia de Meta (API, tarifas, verificación del negocio) | Cambio de precio o bloqueo del número | Puerto intercambiable; usar solo la API oficial; confirmar si el número actual puede seguir en la app de WhatsApp Business |

**Preguntas abiertas**

- [ ] Elegir el proveedor de WhatsApp Business (v2).
- [ ] Decidir si el agente local de impresión se distribuye como programa instalable o como servicio del sistema operativo.
- [ ] Definir el tamaño inicial de Cloud SQL al ver los precios reales.
- [ ] Confirmar el ancho del ticket (58 u 80 mm) y el modelo de impresora.
- [ ] Decidir dónde se aloja el modelo de IA y medir su costo por conversación.
- [ ] Confirmar si el número actual de la pollería puede seguir en la app de WhatsApp Business mientras está conectado a la API.

