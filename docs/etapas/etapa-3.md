# Etapa 3 — Caja, pagos e impresión

Épicas de referencia: E5, E7 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
Pagos mixtos, bandeja compartida de Yape/Plin/transferencia por confirmar con alerta de sonido y visual, caja (apertura, cierre, arqueo, turnos), devoluciones con PIN, impresión ESC/POS vía agente local con cola, reimpresión registrada y respaldo por navegador.

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- Nunca se cobra más de lo adeudado ni se devuelve más de lo cobrado
- Pago digital queda por confirmar hasta que alguien con permiso lo confirma; rechazo reabre saldo
- Alerta llega a todas las cajas con permiso
- Impresora caída no frena la venta; trabajo queda en cola con estado de error
- Cierre de caja cuadra con pagos confirmados

## Revisión al cerrar la etapa
Ejecutar `/review-stage 3` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
Demo de fin de enero: pedido → cocina → cobro → ticket impreso, con Yape confirmado desde otra tablet.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa 4.
