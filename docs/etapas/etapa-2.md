# Etapa 2 — Cocina y tiempo real

Épicas de referencia: E6 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
KDS por estación (horno, cocina, despacho), ruteo por tabla, estados con PIN, devolución desde despacho, sonido, reconexión con estado actual por API, WebSocket con salas por sede y estación.

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- Confirmar un pedido crea tareas por estación
- Cada transición registra cocinero y hora
- Todos los ítems listos → pedido listo
- Reconexión recupera estado sin depender de lo oído
- Una sede no recibe avisos de otra

## Revisión al cerrar la etapa
Ejecutar `/review-stage 2` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
Flujo toma→cocina→listo en las 3 tablets, con tiempos por estación y responsable medidos.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa 3.
