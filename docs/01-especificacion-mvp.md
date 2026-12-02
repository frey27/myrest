# Especificación del MVP (formato to-spec)

Detalle por módulo, reglas y parámetros: `referencia/03-mvp-modulos-y-reglas.md`. Eventos: `referencia/04-catalogo-de-eventos.md`. Arquitectura: `referencia/02-arquitectura.md`. Las erratas de `00-decisiones-que-prevalecen.md` mandan.

## Problema
Un restaurante pequeño (pollería, 350 pedidos/día) opera con herramientas separadas: toma pedidos a mano, confirma Yape/Plin sin saber quién recibió qué, despacha delivery sin control de viajes ni cuadre, no mide tiempos de cocina y cumple SUNAT con esfuerzo. Las plataformas existentes cobran comisión por ventas (2–3,5 %), lo que los dueños rechazan.

## Solución
POS web instalable (PWA) en tablets: pedido → comanda por estación → cocina (KDS) → salida → cobro → comprobante → cierre, con trazabilidad por usuario y tiempos. Suscripción fija mensual.

## Historias de usuario
1. Como cajero, tomo un pedido de salón, llevar o delivery y lo confirmo; el sistema calcula totales.
2. Como cocinero, veo en mi estación solo mis ítems, los marco en preparación/listo con mi PIN.
3. Como despachador, reviso y devuelvo ítems; armo el pedido.
4. Como encargado, asigno el delivery a un motorizado y apruebo acciones sensibles con mi PIN.
5. Como motorizado, veo lo que debo cobrar y marco entregado/fallido.
6. Como cajero, registro pagos mixtos; Yape/Plin quedan por confirmar en una bandeja compartida con alerta hasta que alguien confirma.
7. Como cajero, emito el ticket; al cerrar se genera comprobante en estado pendiente (no se envía solo).
8. Como dueño, recibo aviso de comprobantes pendientes con tiempo restante y apruebo su envío a SUNAT.
9. Como dueño, veo métricas básicas: tiempos de atención individuales y totales, más vendidos, estrellas, resumen diario.
10. Como encargado, cierro caja y cuadro al motorizado.
11. Como cliente, doy consentimiento; mis datos solo se usan con él; descuento por DNI si lo entrego.
12. Como administrador, edito carta, estaciones, roles y parámetros sin tocar código.

## Decisiones de implementación
Ver `00-decisiones-que-prevalecen.md` y `referencia/02-arquitectura.md` (13 secciones). Resumen: monolito modular en 3 piezas (API, tiempo real, trabajador), 11 módulos base, outbox + Pub/Sub, RLS por sede, puertos/adaptadores, WebSocket con salas por sede y estación, Identity Platform, Nubefact como primer adaptador.

## Decisiones de pruebas
- Pruebas de unidad derivadas de criterios del ticket.
- Pruebas de contrato por módulo contra el catálogo de eventos.
- Prueba de arquitectura (imports y consultas entre módulos).
- Prueba de aislamiento entre sedes por cada endpoint.
- Prueba del sistema completo del flujo del pedido con dobles de Nubefact e impresora.
- Prueba de carga: 400 pedidos/día con picos de almuerzo y cena.
- Prueba automática de que ningún evento contiene datos personales.

## Fuera de alcance
Modo sin conexión; pasarela de pagos; confirmación automática de Yape; GPS y rastreo en tiempo real; rutas optimizadas; WhatsApp e IA; cuenta del dueño multisede; inventario con recetas; QR; propina; mesas con plano y división de cuenta; pedidos programados; envío automático a SUNAT.

## Notas
Éxito del MVP: se ingresa un pedido, llega a las tablets, cocina lo termina, caja cobra (método a elección), imprime ticket o boleta (pregunta DNI/factura/simple) y el comprobante queda guardado a la espera de que el dueño apruebe su envío.
