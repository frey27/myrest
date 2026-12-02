> **Documento de referencia (copia exportada).** Si algo aquí contradice `docs/00-decisiones-que-prevalecen.md`, **manda ese archivo**. Ver sus erratas.

# Especificación maestra — POS + CRM para restaurantes

2026-10-29 · Frey Mauricio Enciso Quichca

## 1. Problema y contexto

Los restaurantes pequeños y medianos del Perú venden por salón, para llevar y por delivery con herramientas separadas, sin datos limpios de sus clientes ni de sus tiempos de cocina, y con la carga de emitir boletas y facturas electrónicas a SUNAT. El objetivo es un POS con CRM integrado, vendido como SaaS de gama baja a media, que primero se valida en las 3 sedes de la pollería de la familia.

**Dolores que resuelve**

- Cada sede opera por su cuenta: carta, estaciones de cocina, usuarios y a veces RUC propios.
- El cobro por Yape/Plin se confirma a mano y con varias cajas nadie sabe quién recibió el pago.
- Los pedidos de delivery (≈72 por día en el piloto, 6.611 entre el 1 de mayo y el 31 de julio) se despachan sin viajes ni cuadre del motorizado.
- No hay registro de tiempos por estación, incidentes ni reclamos que permita mejorar la operación.
- Los datos de clientes no se capturan con consentimiento ni se usan para descuentos u ofertas.

**Contexto del piloto**

- Volumen estimado: 300–400 pedidos por día en total; se diseña para 500.
- Ventas aproximadas del piloto: salón ≈12 mil y delivery 3–4 mil en el mismo periodo (delivery ≈30–40 % del total).
- Presupuesto de infraestructura: ≈US$100 al inicio, con alertas de gasto.
- Conexión a internet disponible; no hay modo sin conexión en el MVP.

**Quién lo usa**: cajero, mozo, cocina (por estación), despachador, motorizado, encargado y dueño. Los roles son editables por cada local.

**Cómo se usará este documento**: es la especificación maestra de planificación. No se construye nada todavía; Claude Code recibirá esta especificación, una por módulo y los tickets, y el usuario le conectará GitHub por su cuenta.

## 2. Solución y alcance por fases

La solución es una plataforma web instalable (PWA) en tablets y PC, multi-local, con 11 módulos activables por plan (básico, intermedio, avanzado). El MVP cubre la venta completa de una pollería en un solo local; el resto se agrega por fases sin rehacer lo anterior.

| Fase | Objetivo | Alcance principal |
|---|---|---|
| MVP | Vender, cobrar y emitir comprobantes en un local | Identidad y planes, carta, pedidos (salón/llevar/delivery), pagos con bandeja "por confirmar", cocina por estaciones, facturación SUNAT vía PSE/OSE, CRM básico con consentimiento, delivery básico con viajes, impresión de tickets, reclamos internos, resumen diario |
| v1 (piloto familiar) | Usarlo en las 3 sedes reales | Ajustes por uso real, cuadre del motorizado, segmentos del CRM, estadísticas de tiempos por estación, endurecer seguridad y respaldos |
| v1.5 | Crecer en lo operativo | Cuenta del dueño sobre varios locales, asignación sugerida de delivery, segundo medio de pago automático opcional (pasarela), mejoras de tablero |
| v2 | Valor diferencial | API de pedidos para agente conversacional (WhatsApp), asistente del dueño, predicciones, optimización de rutas premium, módulo de compras a proveedores |
| Lanzamiento al mercado | Vender a terceros | Contrato y términos validados por abogado, facturación de la suscripción, onboarding, base de datos dedicada como opción de pago |

**Principios del alcance**

- El límite de aislamiento de datos es el local, no la empresa.
- Todo lo que varía entre restaurantes es un parámetro, no código: modo de pago, cuándo pasa a cocina, reglas de cancelación, acumulación de descuentos, estaciones, roles.
- Los datos se capturan limpios desde el día 1 aunque los tableros ricos lleguen después.
- Lo que no entra en el MVP deja un "caminito" (contrato de API o evento) para no rehacer.

## 3. Glosario del dominio

Estos términos se usan con el mismo significado en todas las especificaciones y tickets.

| Término | Significado |
|---|---|
| Local (sede) | Unidad de operación y de aislamiento de datos. Tiene su propia carta, estaciones, usuarios y, si corresponde, RUC. |
| Cuenta | Contrato de suscripción. En el MVP una cuenta tiene un local; después habrá una "cuenta del dueño" sobre varios locales. |
| Plan | Paquete (básico, intermedio, avanzado) que activa módulos y límites, validado en el servidor. |
| Rol / permiso | Conjunto editable de acciones permitidas (por ejemplo "portero"). Se hace cumplir en el servidor. |
| PIN | Código corto para cambio rápido de usuario en un dispositivo autorizado y para autorizar acciones sensibles. |
| Carta | Catálogo de productos, categorías, variantes, combos y precios de un local. |
| Combo | Producto compuesto por componentes; se divide por componente hacia cada estación. |
| Pedido | Orden de uno o más ítems con canal salón, llevar o delivery. |
| Canal | Origen y destino del pedido: salón, para llevar o delivery. |
| Modo de pago | Parámetro: "pagar al ordenar" u "ordenar y pagar después". |
| Cuándo pasa a cocina | Parámetro que define el momento en que el pedido llega a las estaciones. |
| Estación | Punto de preparación (piloto: horno, cocina, despacho), con su propia pantalla. |
| KDS | Pantalla de cocina por estación con estados nuevo, en preparación y listo. |
| Tabla de ruteo | Regla que asigna cada producto o categoría a una estación. |
| Agotado / quedan N | Aviso desde la estación de disponibilidad; la venta forzada requiere PIN de encargado. |
| Incidencia | Registro de un problema en un pedido (error, demora, devolución) con motivo de un catálogo editable. |
| Pagos por confirmar | Bandeja compartida por todas las cajas con pagos Yape/Plin o transferencia pendientes de confirmación manual. |
| Contra entrega | Delivery que se cobra al entregar; queda "pendiente de cobro contra entrega". |
| Viaje | Salida de un motorista con uno o varios pedidos, con hora de salida, entrega y retorno. |
| Cuadre del motorizado | Cierre del viaje que concilia lo cobrado contra lo entregado. |
| Zona | Área de delivery con nombre, definida por el administrador. |
| Comprobante | Boleta, factura o nota de crédito electrónica emitida vía PSE/OSE. |
| PSE / OSE | Proveedor de servicios electrónicos autorizado por SUNAT (primero Nubefact, intercambiable). |
| Cliente (CRM) | Persona con documento (DNI, CE, pasaporte, RUC o sin documento), nombre, teléfono como llave, correo opcional y dirección. |
| Consentimiento | Autorización registrada para dos fines: descuentos e historial, y ofertas por WhatsApp. |
| Seudónimo | Identificador de cliente sin datos personales, usado en eventos y analítica. |
| Evento | Registro inmutable con id, fecha-hora y versión de algo que ocurrió en el sistema. |
| Reclamo interno | Registro para analítica (no es libro de reclamaciones virtual). |

## 4. Historias de usuario transversales

Estas historias cruzan varios módulos. Las historias detalladas de cada módulo están en su especificación propia.

**Dueño y administrador**

1. Como dueño, quiero que cada sede tenga su carta, estaciones y usuarios independientes, para que una sede no afecte a otra.
2. Como dueño, quiero activar o desactivar módulos según mi plan, para pagar solo lo que uso.
3. Como administrador, quiero crear roles con permisos a medida (por ejemplo "portero"), para dar a cada persona solo lo que necesita.
4. Como dueño, quiero un resumen diario de ventas, canales y tiempos, para decidir sin hojas de cálculo.
5. Como dueño, quiero que todo cambio (crear, editar, borrar, cambiar de estado) quede con fecha, hora y responsable, para auditar cualquier diferencia.
6. Como administrador, quiero configurar reglas (modo de pago, cuándo pasa a cocina, cancelaciones, descuentos) sin pedir cambios de código, para adaptar el sistema a mi local.

**Cajero**

1. Como cajero, quiero registrar un pedido de salón, llevar o delivery en pocos toques, para no hacer cola a los clientes.
2. Como cajero, quiero cobrar en efectivo, tarjeta (POS externo), transferencia o Yape/Plin y emitir boleta o factura, para cerrar la venta de una vez.
3. Como cajero, quiero ver una bandeja de pagos por confirmar con alerta sonora y visual, para saber qué Yape ya entró, sin importar en qué caja se registró.
4. Como cajero, quiero que la venta siga aunque SUNAT o el proveedor esté caído, para no detener el local; el comprobante se reintenta solo.
5. Como cajero, quiero pedir el documento del cliente y registrar su consentimiento con un interruptor, para aplicar el descuento por DNI.

**Cocina y despacho**

1. Como cocinero, quiero ver en mi pantalla solo lo de mi estación, con colores según el tiempo transcurrido, para priorizar.
2. Como cocinero, quiero marcar un pedido en preparación o listo con mi PIN, para que quede quién y cuándo.
3. Como cocinero, quiero avisar "quedan N" o "agotado" y que la caja lo vea, para evitar vender lo que no hay.
4. Como despachador, quiero ver el aviso de pedido completo, para armar y entregar sin esperar.

**Delivery**

1. Como despachador, quiero agrupar varios pedidos en un viaje con un motorista, para salir eficientemente.
2. Como despachador, quiero ver el estado de cada motorista (libre, en ruta, descanso), para asignar con criterio.
3. Como encargado, quiero cuadrar al motorizado al cerrar el viaje, para no perder dinero contra entrega.

**Cliente**

1. Como cliente, quiero que mis datos se usen solo para lo que autoricé, para sentirme seguro.
2. Como cliente, quiero recibir mi comprobante y poder ver mi historial si lo pido, para tener respaldo.

**Equipo técnico y negocio**

1. Como operador de la plataforma, quiero que cada sede esté aislada a nivel de base de datos, para que una falla de código no filtre datos entre clientes.
2. Como operador, quiero separar un módulo en servicio propio en días o semanas si el volumen lo exige, para escalar sin reescribir.
3. Como futuro agente de IA, quiero enviar pedidos por una API con clave por local y protección contra duplicados, para integrar WhatsApp sin tocar el núcleo.

## 5. Decisiones de arquitectura

La arquitectura es un monolito modular en tres piezas, con reglas que se verifican automáticamente, para tener el orden de los microservicios sin su costo de operación con un presupuesto de ≈US$100.

**Las tres piezas**

- API principal: recibe las operaciones de las tablets y del panel, aplica reglas de negocio y escribe en la base de datos.
- Servicio de tiempo real: empuja a las pantallas los cambios de cocina, caja y bandeja de pagos.
- Trabajador en segundo plano: envía comprobantes a SUNAT con reintentos, imprime, procesa eventos y tareas programadas.

**Las seis reglas obligatorias** (cada una con una prueba de arquitectura que falla el build si se rompe)

1. Cada módulo es dueño de sus tablas; nadie más las toca.
2. Los módulos se hablan solo por contratos públicos tipados o por eventos.
3. No hay consultas entre módulos; los datos necesarios se copian al momento de la venta (precio, nombre del producto, datos del cliente).
4. Los eventos llevan id del local, id único, fecha-hora y versión; la entrega es confiable y los consumidores son idempotentes.
5. Hay pruebas de contrato entre módulos.
6. Las migraciones de base de datos son por módulo.

Separar un módulo en servicio propio se estima en días a semanas porque estas reglas ya lo dejan aislado.

**Decisiones de tecnología**

| Área | Decisión | Motivo |
|---|---|---|
| Lenguaje y runtime | TypeScript sobre Node.js 26 LTS | Un solo lenguaje; contratos de API tipados de punta a punta |
| Repositorio | Uno solo (monorepo) | Cambios coordinados y reglas verificables en un lugar |
| Cliente | React/Next.js como PWA instalable en tablets | Sin tienda de apps; actualización inmediata |
| Base de datos | PostgreSQL 18 con seguridad por filas (RLS) por local | Aislamiento fuerte con base compartida; base dedicada como opción de pago. PostgreSQL 19 se evalúa más adelante |
| Nube | Google Cloud, región São Paulo | Latencia razonable y presupuesto bajo |
| Cómputo y datos | Cloud Run, Cloud SQL, Pub/Sub, Secret Manager | Gestionados, sin servidores propios |
| Infraestructura como código | Terraform | Entorno reproducible |
| Analítica avanzada | BigQuery más adelante | Se activa cuando haya volumen |
| Autenticación | Identity Platform de Google: inicio de sesión, 2FA, sesiones | No inventar seguridad propia |
| Autorización | Roles y permisos propios, validados en el servidor; PIN para cambio rápido en dispositivos autorizados | Roles editables por local |
| Planes | Los planes activan módulos y límites en el servidor | El cliente no puede saltarse el plan |
| Costos | Prueba gratuita de $300 por 90 días; decidir hacia el día 80; alertas de presupuesto en $50 y $100 | Control del gasto |

**Integraciones detrás de puertos intercambiables**: facturación (Nubefact primero), impresión, WhatsApp y pasarelas de pago. Cambiar de proveedor no debe tocar el núcleo.

**Impresión**: ticket compacto ESC/POS de 58 u 80 mm (a confirmar por el usuario). Una impresora USB en el MVP; se prefiere un agente local de impresión y WebUSB (Chrome/Edge) como alternativa. Los tickets de cocina salen por estación.

**Sin modo sin conexión en el MVP**: el local necesita internet; se registra como riesgo.

**Camino para IA**: solo se deja la API de pedidos con claves por local y protección contra duplicados; el agente conversacional y el asistente del dueño son posteriores.

## 6. Datos, eventos y trazabilidad

Todo lo que ocurre queda en un registro de eventos inmutable con fecha-hora, y los datos personales viven solo en el CRM; la analítica trabaja con seudónimos.

**Registro de eventos**

- Se registra la creación, edición, eliminación y cambio de estado de cualquier entidad relevante: pedido, pago, comprobante, cliente, carta, usuario, viaje, incidencia.
- Cada evento lleva: id del local, id único, fecha-hora, versión del esquema, usuario responsable (o sistema), entidad afectada, valores anterior y nuevo cuando aplique, y motivo si la regla lo exige.
- Los eventos no se editan ni se borran; una corrección es un evento nuevo.
- La entrega a otros módulos es confiable (al menos una vez) y los consumidores son idempotentes.

**Frontera de datos personales**

- El CRM guarda los datos completos del cliente.
- Los eventos y la analítica llevan solo un identificador seudónimo del cliente, sin nombre, documento, teléfono, correo ni dirección.
- El pedido guarda una copia de lo necesario para entregar y facturar (por ejemplo la dirección de ese delivery), no una referencia viva al CRM.

**Qué se captura para analítica desde el día 1**

- Tiempos por estado del pedido y por estación, con el responsable (por PIN).
- Canal, modo de pago, medio de pago, descuentos aplicados y su motivo.
- Cancelaciones y ediciones con motivo y porcentaje retenido.
- Incidencias y reclamos internos con motivo del catálogo.
- Tiempos de viaje: salida, entrega, retorno, zona y motorista.
- Agotados y ventas forzadas.

**Principios de modelado**

- Todo registro de negocio pertenece a un local; la seguridad por filas lo hace cumplir.
- Los precios, nombres e impuestos se copian a la línea del pedido al vender; cambiar la carta no altera ventas pasadas.
- Los correlativos de comprobantes los controla el sistema: sin saltos ni duplicados.
- Los porcentajes de impuesto dependen de la fecha y del tipo de restaurante, no están fijos en el código.

## 7. Seguridad, privacidad y cumplimiento

La seguridad se apoya en servicios gestionados, aislamiento por local en la base de datos y permisos validados siempre en el servidor; el cumplimiento legal se valida con un abogado antes de comercializar.

**Seguridad**

- Inicio de sesión, 2FA y sesiones con Identity Platform; no se programa autenticación propia.
- Permisos verificados en el servidor en cada operación; ocultar un botón en pantalla nunca es la única protección.
- PIN para cambio rápido solo en dispositivos autorizados, y para acciones sensibles: cancelar, editar tras cocina, descuentos, venta forzada de agotados.
- Seguridad por filas (RLS) en PostgreSQL con el local como límite; pruebas de aislamiento entre locales.
- Credenciales de SUNAT/PSE y claves de pasarelas guardadas cifradas por restaurante y secretos en Secret Manager.
- Límites de tasa en la API (sin Cloud Armor en el MVP) y claves por local en la API de pedidos.
- Respaldos de la base de datos y prueba periódica de restauración.

**Privacidad (Ley 29733 y D.S. 016-2024-JUS)**

- El restaurante es titular del banco de datos y debe registrarlo ante la ANPD; la plataforma actúa como encargado y necesita contrato de encargo.
- El consentimiento se registra con dos fines separados: descuentos e historial, y ofertas por WhatsApp.
- Formas de captarlo: interruptor verbal del cajero, formulario por QR o en tablet, cartel en el local y QR en el ticket.
- El cliente puede consultar, corregir o pedir la eliminación de sus datos; el sistema debe permitirlo.
- La analítica usa solo seudónimos.
- Hay fechas contradictorias sobre la entrada en vigor del reglamento; se valida con un abogado.

**SUNAT**

- Emisión por PSE/OSE (Nubefact primero) detrás de una capa intercambiable.
- Boleta, factura, nota de crédito y anulación; el documento del cliente es obligatorio si una boleta supera S/700 (total con IGV).
- Tasa de restaurante MYPE: IGV 8 % + IPM 2,5 % = 10,5 % en 2026, 12 % en 2027 y 18 % desde 2028; configurable por restaurante y fecha.
- Si el proveedor falla, la venta continúa y el comprobante queda "pendiente" con reintentos.
- Homologación con el proveedor como actividad separada.

**Reclamos**

- No hay libro de reclamaciones virtual. Solo un registro interno para analítica; se confirma con un abogado si la normativa exige algo más.

## 8. Planes, roles y parametrización

Lo que cambia entre restaurantes es configuración guardada por local; los planes controlan qué módulos y límites existen. Los precios de los planes quedan por definir.

**Planes (por definir con el negocio)**

| Plan | Idea | Módulos |
|---|---|---|
| Básico | Vender y cobrar | Identidad, carta, pedidos, pagos, impresión, facturación |
| Intermedio | Operar con cocina y clientes | Todo lo básico + cocina por estaciones, CRM, delivery básico, reclamos |
| Avanzado | Medir y crecer | Todo lo intermedio + analítica ampliada, API de pedidos, pasarela de pagos, asignación y rutas de delivery, varios locales |

Los límites (usuarios, estaciones, locales, pedidos) también son parte del plan y se validan en el servidor.

**Roles**

- Roles iniciales sugeridos: dueño, administrador, encargado, cajero, mozo, cocinero, despachador, motorizado.
- Cada local crea o edita roles con permisos finos (por ejemplo "portero": solo ver y marcar entrega).
- Acciones sensibles piden PIN adicional de un rol autorizado.

**Parámetros por local**

| Parámetro | Valores |
|---|---|
| Modo de pago | Pagar al ordenar / ordenar y pagar después (por canal) |
| Cuándo pasa a cocina | Al ordenar / al pagar / manual |
| Cancelación y edición por estado del pedido | Permitido o no, con PIN, motivo y % de retención |
| Acumulación de descuentos | Solo el mejor (por defecto) / sumar / en cascada |
| Descuento por registrar DNI | Porcentaje configurable (ejemplo 5 %) |
| Estaciones y tabla de ruteo | Definidas por el local; piloto: horno, cocina, despacho |
| Colores por tiempo en cocina | Umbrales editables |
| Destino por canal | Salón directo o vía despacho; llevar y delivery pasan por despacho |
| Catálogos de motivos | Cancelación, incidencia, reclamo |
| Zonas de delivery | Nombres definidos por el administrador |
| Impuestos | Tasa por restaurante y fecha |
| Pagos | Medios habilitados, QR por caja opcional |
| Impresión | Ancho 58/80 mm y plantilla |

**Reglas de descuento y cupones**: un motor de reglas permite cupones y descuentos con condiciones; con varias reglas aplicables se usa el modo de acumulación configurado.

## 9. Decisiones de pruebas

Las pruebas verifican comportamiento observable en dos puntos de contacto, con la base de datos real y dobles solo para terceros.

- **Punto 1: la API de la aplicación** (HTTP y tiempo real). Las pruebas la llaman como lo haría una tablet y se ejecutan contra un PostgreSQL real, sin base de datos simulada.
- **Punto 2: los puertos de terceros** (Nubefact, impresora, WhatsApp, pasarelas). Se sustituyen por dobles que imitan al tercero, incluidos sus fallos y demoras.
- **Regla de arquitectura**: una prueba automatizada que falla si un módulo toca tablas ajenas o se salta los contratos (las seis reglas de la sección 5).
- **Pruebas de contrato entre módulos** para eventos y contratos públicos.
- **Aislamiento entre locales**: pruebas que intentan leer datos de otro local y deben fallar.
- **Carga**: simulación de 400 pedidos por día, diseñando para 500, incluyendo picos de hora de almuerzo y cena.
- **Pocas pruebas de interfaz de extremo a extremo**, solo para flujos críticos: cobro y cocina.
- **Homologación de SUNAT**: se hace por separado con el proveedor, no como prueba automatizada.
- **Idempotencia**: pruebas de reenvío de eventos y de pedidos duplicados por la API.

Cada historia de usuario de las especificaciones por módulo debe poder verificarse en uno de estos puntos; si una historia no se puede probar así, se reescribe.

## 10. Fuera de alcance

Estos puntos quedan fuera del MVP; algunos dejan un "caminito" técnico para después.

- Modo sin conexión (offline) de la caja y la cocina.
- Inventario y recetas; el módulo de compras a proveedores (pedidos por enlace web, ofertas, mini contrato) es posterior.
- Libro de reclamaciones virtual y ventas por internet; solo existe el registro interno para analítica.
- Agente conversacional de WhatsApp y asistente del dueño; solo se deja la API de pedidos con claves y protección contra duplicados.
- Confirmación automática de Yape o Plin (pasarela Culqi con comisión de ≈3–4 % y límites de S/6–S/500, o lectura no oficial de notificaciones); son módulos opcionales de pago posteriores.
- Seguimiento por GPS del motorizado (requiere app nativa), asignación automática y optimización de rutas con Google Route Optimization u OR-Tools.
- Varias impresoras, lector de código de barras y código de barras en tickets.
- Cuenta del dueño sobre varios locales con RUC distintos y reportes consolidados.
- Analítica avanzada y predicciones; en el MVP solo un resumen diario simple.
- Integración con Binance Card u otros medios no peruanos.
- Facturación de la propia suscripción del SaaS y cobro automático a clientes.
- Aplicación nativa móvil.

## 11. Riesgos, supuestos y preguntas abiertas

**Riesgos**

| Riesgo | Efecto | Mitigación |
|---|---|---|
| Sin modo sin conexión | Una caída de internet detiene el local | Aceptado en el MVP; evaluar modo sin conexión antes del lanzamiento al mercado |
| Confirmación manual de Yape/Plin | Errores o demoras con varias cajas | Bandeja compartida, alerta sonora y visual, prueba con cajeros reales |
| Cambio de precios de Nubefact o Cloud SQL tras la prueba gratuita | Se supera el presupuesto de ≈US$100 | Alertas de gasto, decidir hacia el día 80, capa de facturación intercambiable |
| Consentimiento y reclamos sin validación legal | Exposición legal al comercializar | Validación con abogado antes de vender; contrato de encargo |
| Fechas distintas de entrada en vigor del D.S. 016-2024-JUS | Plazos de adecuación inciertos | Confirmar con abogado |
| Calendario del IGV/IPM (10,5 % en 2026, 12 % en 2027, 18 % desde 2028) | Cálculo incorrecto de impuestos | Tasas por fecha y por restaurante, no fijas |
| Precio de WhatsApp Business por mensaje | Costo de ofertas o respuestas automáticas | Mantener WhatsApp como módulo opcional y revisar tarifas |
| Caída del proveedor de facturación | Comprobantes atrasados | Estado "pendiente" con reintentos |
| Complejidad del monolito modular | Acoplamiento con el tiempo | Seis reglas verificadas por pruebas de arquitectura |
| PostgreSQL 19 anunciado en octubre de 2026 | Decidir si migrar | Empezar con 18 y evaluar luego |

**Supuestos**

- Volumen de diseño: 400 pedidos por día, con margen hasta 500.
- Cada sede opera de forma independiente; puede tener RUC propio.
- Existe una impresora USB por local en el MVP.
- Hay conexión a internet estable en los locales.
- La pasarela de pago automática no es necesaria para el MVP.

**Preguntas abiertas**

- [ ] Ancho del ticket (58 u 80 mm) y modelo de impresora.
- [ ] Cantidad de pedidos de salón y para llevar en el piloto, para completar el estimado de volumen.
- [ ] Resultado de probar con cajeros la confirmación manual de Yape/Plin.
- [ ] Definición final de planes y precios.
- [ ] Costos reales de Nubefact y de Cloud SQL tras la prueba gratuita.
- [ ] Validación legal de consentimiento, reclamos internos y contrato de encargo.
- [ ] Decisión entre ampliar o no con modo sin conexión antes del mercado.

## 12. Registro de decisiones y datos del piloto

**Decisiones tomadas con el usuario**

| Tema | Decisión |
|---|---|
| Producto | POS con CRM integrado para restaurantes, como SaaS de gama baja a media; primer cliente: pollería de la familia con 3 sedes |
| Aislamiento | El local es el límite de datos; MVP con una cuenta y un local |
| Arquitectura | Monolito modular en tres piezas con seis reglas verificadas |
| Nube | Google Cloud, región São Paulo, presupuesto ≈US$100 |
| Facturación | PSE/OSE, Nubefact primero, capa intercambiable |
| Pago | Modo configurable: pagar al ordenar u ordenar y pagar después |
| Yape/Plin | Confirmación manual con bandeja compartida de pagos por confirmar y alerta sonora; Yape Empresas cobra 2,95 % |
| Cocina | Estaciones por local; piloto: horno, cocina, despacho, con 3 tablets |
| Delivery | Viajes con un motorista y varios pedidos; asignación manual; cobro contra entrega y cuadre |
| Consentimiento | Interruptor del cajero, QR o formulario en tablet; dos fines separados |
| Reclamos | Solo registro interno para analítica |
| IA | Solo el camino: API de pedidos con claves por local |
| Documentación | Especificaciones y tickets como documentos; Claude Code los llevará a GitHub después |
| Etiquetas de triaje | Las cinco por defecto: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix |
| Instrucciones para el agente | Archivo CLAUDE.md propuesto con las seis reglas de módulos |

**Datos del piloto (pollería familiar)**

| Dato | Valor |
|---|---|
| Pedidos de delivery, 1 mayo – 31 julio | 6.611 en 92 días (≈72 por día) |
| Ventas de salón | ≈12 mil |
| Ventas de delivery | 3–4 mil |
| Peso de delivery | ≈30–40 % |
| Pedidos totales por día (estimado) | 300–400; máximo de diseño 500 |
| Sedes | 3, independientes |

## 13. Índice de especificaciones por módulo

Cada módulo tendrá su propia especificación con historias de usuario, decisiones de implementación, decisiones de pruebas, fuera de alcance y notas. Después se generan los tickets. Todas están pendientes hasta que se valide esta especificación maestra.

| N.º | Módulo | Alcance | Estado |
|---|---|---|---|
| 1 | Identidad, roles y planes | Cuentas, locales, usuarios, roles editables, PIN, planes y límites | Pendiente |
| 2 | Carta | Productos, categorías, variantes, combos, precios, importar y exportar | Pendiente |
| 3 | Pedidos (POS) | Canales, modos de pago y de envío a cocina, edición y cancelación, descuentos y cupones | Pendiente |
| 4 | Pagos | Efectivo, tarjeta, transferencia, Yape/Plin, bandeja por confirmar, caja y cierre | Pendiente |
| 5 | Cocina (KDS) | Estaciones, ruteo, estados, tiempos, agotados, incidencias | Pendiente |
| 6 | Facturación SUNAT | Boleta, factura, nota de crédito, anulación, correlativos, reintentos | Pendiente |
| 7 | CRM | Clientes, consentimiento, segmentos, historial | Pendiente |
| 8 | Delivery básico | Zonas, viajes, motoristas, contra entrega, cuadre | Pendiente |
| 9 | Reclamos internos | Registro, catálogo de motivos, vínculo con pedido | Pendiente |
| 10 | Analítica | Resumen diario, eventos, seudónimos | Pendiente |
| 11 | Impresión | Tickets de venta y de cocina, ancho 58/80 mm | Pendiente |

El orden de construcción propuesto para los tickets es: identidad, carta, pedidos, pagos, cocina, impresión, facturación, CRM, delivery, reclamos y analítica.

