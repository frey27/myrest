# Flujo del pedido y hoja de ruta

## Flujo de un pedido (14 pasos)
| N.º | Qué pasa | Quién | Evento |
|---|---|---|---|
| 1 | Entra el pedido (salón/mostrador o teléfono/WhatsApp para delivery) | Cajero o mesero | — |
| 2 | Se abre el pedido: canal, mesa/dirección, productos, notas; agotado no se puede agregar | Cajero/mesero | `pedido.creado` |
| 3 | Delivery: zona (suma envío), dirección, teléfono; DNI → cliente y descuento | Cajero | `cliente.registrado`, `descuento_dni.aplicado` |
| 4 | Se confirma y se calcula el total; se copian productos y precios | Cajero | `pedido.confirmado` |
| 5 | Salen comandas por estación y aparecen en horno/cocina/despacho con sonido | Sistema | reacciona a `pedido.confirmado` |
| 6 | El cocinero toma su ítem y lo marca en preparación con su PIN | Cocinero | `item_cocina.en_preparacion` |
| 7 | Lo marca listo; todos listos → pedido listo | Cocinero | `item_cocina.listo`, `pedido.listo` |
| 8 | Despacho revisa y arma; si hay problema lo devuelve | Despacho | `item_cocina.devuelto` |
| 9 | Salón/llevar: entrega en mesa o mostrador. Delivery: cola y asignación a motorizado | Mesero/encargado | `entrega.asignada` |
| 10 | Motorizado sale; ticket de ruta con lo que debe cobrar | Motorizado | `entrega.en_camino` |
| 11 | Entrega al cliente; delivery marca entregada o fallida | Mesero/motorizado | `pedido.entregado`, `entrega.entregada` |
| 12 | Cobro (efectivo, tarjeta, transferencia, Yape/Plin, mixto); digitales quedan por confirmar | Cajero/motorizado | `pago.registrado`, `pago.confirmado` |
| 13 | Cierre al estar entregado y pagado; comprobante en estado **pendiente de aprobación del dueño**; ticket impreso | Sistema | `pedido.cerrado`, `comprobante.pendiente` → `emitido`/`aceptado` tras aprobar |
| 14 | Cierre de caja, cuadre del motorizado, resumen diario | Cajero, motorizado, sistema | `caja.cerrada`, `cuadre_motorizado.cerrado`, `resumen_diario.generado` |

El cobro puede ir antes del paso 4 (cobrar al ordenar) o antes del 11 (delivery pagado por Yape).

## Casos distintos (todos con motivo; PIN del encargado donde se indica)
Cancelación antes de cocina (sin PIN) · cancelación con pedido en cocina (PIN, exige devolver pago) · edición tras confirmar (PIN si ya está en preparación; reimprime comanda "modificada") · agotado (bloquea; venta forzada con PIN) · Yape/Plin no llega (rechazo, se reabre saldo) · devolución solo hasta lo cobrado (PIN; nota de crédito si hay comprobante) · entrega fallida (queda pendiente de decisión del encargado) · sin internet en caja · impresora falla (reintenta, avisa, reimpresión registrada, respaldo por navegador) · Nubefact no responde (comprobante pendiente, no frena el cobro) · boleta > S/ 700 sin documento (rechazo) · anulación de comprobante (PIN, con motivo).

## Hoja de ruta
| Fase | Contenido |
|---|---|
| MVP | 11 módulos base, 1 sede, flujo completo, métricas básicas, aprobación del dueño para SUNAT |
| v1 | Ajustes del piloto, estadísticas de tiempos por estación/turno, respaldos y seguridad endurecidos |
| v1.5 | Cuenta del dueño multisede, asignación sugerida de delivery, pasarela de pagos, tableros comparativos, web de pedidos propia con pasarela |
| v2 | API de pedidos, WhatsApp (Flow + IA), asistente del dueño, rutas, compras a proveedores, predicciones |
| Después | Inventario con recetas, carta con QR, base de datos dedicada opcional |

## Módulos base (11)
Identidad · Carta · Pedidos · Pagos · Cocina · Impresión · Facturación · CRM · Delivery · Reclamos · Analítica.
