# Etapa 5 — Integración y piloto paralelo

Épicas de referencia: E12 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
Prueba de carga (400 pedidos/día, picos), aislamiento total, homologación Nubefact, ensayo de caída de internet/impresora/proveedor, respaldos y restauración, piloto en paralelo con el sistema actual de la pollería.

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- Ninguna pantalla supera el tiempo de la tabla de parámetros
- Cero eventos en cola de errores tras la carga
- Batería de aislamiento entre sedes rechaza todo cruce
- Restauración de respaldo probada
- Informe de diferencias entre el sistema actual y MyRest

## Revisión al cerrar la etapa
Ejecutar `/review-stage 5` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
Un día completo de operación real sin ayuda técnica; el autor acepta.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa v1.
