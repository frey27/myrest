# Etapa 1 — Carta y pedidos

Épicas de referencia: E3, E4 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
Carta (categorías, variantes, combos, precios, agotados, importar/exportar; semilla de `docs/carta-las-nieves.md`) y Pedidos (salón, llevar, delivery; totales, descuentos, cupones, descuento por DNI; copia de precios al confirmar).

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- El total se calcula en servidor; cambiar la carta no altera pedidos confirmados
- Producto agotado no se agrega; venta forzada exige PIN y queda registrada
- Promo de delivery solo en ese canal
- Cancelar/editar según reglas y PIN
- Combos se dividen por estación
- Contrato de eventos pedido.* verificado

## Revisión al cerrar la etapa
Ejecutar `/review-stage 1` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
Un pedido de cada canal se crea, confirma, edita y cancela con eventos correctos; tablet de caja usable.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa 2.
