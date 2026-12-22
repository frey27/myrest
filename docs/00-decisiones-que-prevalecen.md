# Decisiones que prevalecen y erratas

Este archivo manda sobre `docs/referencia/*` (exportados de documentos anteriores). Donde difieran, gana esto.

## Contexto
- Autor: Frey Enciso, proyecto personal, español. Cliente piloto: pollería familiar "Las Nieves".
- **Piloto = UNA sede** (no tres como dicen los docs viejos). ~350 pedidos/día (diseño hasta 500), delivery 30–40 %. Estaciones: horno, cocina, despacho (3 tablets).
- Modelo comercial: **suscripción mensual fija; nunca comisión por ventas.** Soporte virtual. Política de protección de datos ya redactada.
- Pago del desarrollo y precios: asunto del autor; no tocar.

## Erratas frente a los documentos de referencia
| Tema | Dice el doc viejo | Vale ahora |
|---|---|---|
| Caché/infra | Memorystore (Redis), Cloud Armor | **No** en el MVP. Límites de tasa en la API; sesiones PIN en Postgres/memoria; fan-out por Pub/Sub. Reevaluar si hay carga real. |
| SUNAT | Emisión automática al cerrar | **Se guarda como pendiente** y se notifica al dueño con el tiempo restante del plazo; el dueño aprueba el envío (su contador decide). Nubefact falla → reintentos tras aprobación. |
| Responsables | Algunos eventos sin actor | **Todo evento registra usuario responsable**: cocina, horno, caja, salón/mozo, delivery. |
| Delivery | Asignación sin métricas | **Asignación de motorizado y métricas básicas dentro del MVP.** Rastreo en tiempo real: fuera. |
| Métricas básicas | Resumen diario simple | Tiempos de atención individual y total, productos más vendidos, estrellas. Datos de clientes solo con consentimiento. |
| WhatsApp | v2 con IA | Sigue en v2. Diseño preferido: el bot envía un enlace, el cliente pide en la web propia y vuelve a WhatsApp con el mensaje del pedido. Flow ya existe pero no se usa tal cual. |
| Web de pedidos propia | — | v1.5, con pasarela de compra. Es superficie pública: requiere protección (límites, captcha, validación). |
| Sedes | 3 sedes | 1 sede en piloto; el modelo multi-sede se mantiene. |
| Nube | ≈US$100/mes | Estimación previa ≈US$91 (~S/315) con Memorystore/Armor; será menor sin ellos (recalcular). Crédito Google US$300 por 90 días cubre el piloto. |
| Carta — campos de producto (sección 4) | Nombre, descripción corta, foto, precio, categoría, estado, estación, variantes, acompañamientos, combos, IGV | **Suma**: código de producto autogenerado y secuencial (el administrador no lo escribe); "en oferta" con descuento automático (% o monto, se evalúa junto con el motor de descuentos de Pedidos, sección 5 — no es un precio distinto escrito a mano); "complementos" = acompañamientos ya documentados (siguen la estación del producto principal) **más** extras opcionales nuevos con costo adicional (ej. "+ queso S/3"), multi-seleccionables entre sí, a diferencia de las variantes (que son excluyentes: eliges un tamaño, no varios). Nombre abreviado: descartado, no hace falta para el MVP. |

## Reglas de negocio confirmadas
- Cobro: efectivo, tarjeta (POS externo), Yape/Plin y transferencia (quedan "por confirmar" en bandeja compartida con alerta de sonido y visual), combinados permitidos.
- Comprobante obligatorio con documento > S/ 700. IGV MYPE: 10,5 % en 2026, 12 % en 2027, 18 % desde 2028 (tasa por fecha y por restaurante).
- Acciones con PIN del encargado: cancelar con pedido en cocina, editar en preparación, forzar agotado, descuentos manuales, devoluciones, anular comprobante.
- Impresión: cada cliente usa su ticketera (58/80 mm, ESC/POS); el costo es papel. Ancho por defecto 80 mm.
- Sin modo sin conexión en el MVP (aceptado). La pantalla de caja guarda y reintenta al volver la conexión cuando es posible.
- **Ruteo de cocina a estaciones, totalmente paramétrico (2026-12-22, resuelve la pregunta abierta que dejó el ticket 24 sobre estación/combos):** nunca una regla fija por producto o por "el acompañamiento sigue al principal". La tabla de ruteo resuelve por producto, por categoría, por acompañamiento (independiente de su producto principal) y por canal — el encargado la edita libremente. Detalle completo y ejemplos reales del piloto (pollo→horno, su papa→zona de freidoras, ensalada/gaseosa ruteando distinto según salón vs. para llevar, sustitución de papa por camote) en `docs/referencia/03-mvp-modulos-y-reglas.md`, sección 7 (Cocina). Esto es insumo de diseño para cuando se construya la épica E6 (Cocina), todavía sin tickets.

## Pendientes (no inventar; preguntar al autor)
- Ancho de ticket e impresora real (baja prioridad).
- Precio real de la gaseosa 1,5 L (referencia S/ 11).
- ¿"Pollo sin papa S/ 50" es el pollo entero sin papas? (sin confirmar).
- Dónde se aloja el modelo de IA de la tesis y su costo por conversación.
- Si el número actual de la pollería puede seguir en la app WhatsApp Business conectado a la API.
- Cobrar al ordenar o al final (parámetro por sede; sugerido: salón al final, llevar al ordenar).

## Hoja de ruta
MVP → v1 (ajustes del piloto) → v1.5 (cuenta del dueño, asignación sugerida, pasarela, tableros, web de pedidos propia) → v2 (API de pedidos, WhatsApp + IA, rutas, compras a proveedores) → después (inventario con recetas, QR).
