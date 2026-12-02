# Etapa 4 — Comprobantes, CRM, delivery y métricas

Épicas de referencia: E8, E9, E10, E11 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
Facturación (Nubefact) con comprobante PENDIENTE de aprobación del dueño y aviso con tiempo restante del plazo; boleta > S/ 700 exige documento; nota de crédito y anulación; CRM con consentimiento y seudónimo; delivery con zonas, asignación de motorizado, viaje, cuadre contra entrega (sin rastreo); reclamos; métricas básicas (tiempos individuales y totales, más vendidos, estrellas, resumen diario).

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- Ningún comprobante se envía sin aprobación del dueño
- Nubefact caído/duplicado/rechazado no frena el cobro; reintento idempotente
- IGV por fecha y restaurante
- Datos personales solo en CRM; analítica usa seudónimo y exige consentimiento
- Cuadre del motorizado suma lo cobrado contra lo entregado
- Eventos llevan responsable de cada etapa

## Revisión al cerrar la etapa
Ejecutar `/review-stage 4` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
Flujo completo con doble de Nubefact; el dueño ve y aprueba pendientes; métricas del día correctas.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa 5.
