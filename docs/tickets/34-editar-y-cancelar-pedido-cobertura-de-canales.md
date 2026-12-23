# 34 — Editar y cancelar un pedido desde la pantalla, cobertura de los 3 canales

Etapa: 1 · Hallazgos de `/review-stage 1` (no está en `docs/referencia/07-tickets-originales.md`)

## Qué construir
Dos hallazgos críticos del cierre de Etapa 1, confirmados por el auditor de sistema:

1. **Sin ruta HTTP ni pantalla para editar o cancelar un pedido.** `modificarPedido`/`cancelarPedido` (tickets 25/26) están bien implementados y probados a nivel de módulo, pero nunca se expusieron por `apps/api` ni tenían ningún control en `apps/web`. Bloquea el criterio de salida literal de la etapa: "se crea, confirma, **edita y cancela** ... tablet de caja usable".
2. **Solo el canal salón se había probado de punta a punta** (crear → confirmar) desde la pantalla real. Ningún test ejercía "llevar" o "delivery" con el flujo completo, ni una secuencia completa crear→confirmar→editar→cancelar para ningún canal.

## Bloqueado por
- Ninguno

## Estado
hecho

## Criterios de aceptación
- [x] `POST /pedidos/:id/modificar` y `POST /pedidos/:id/cancelar` existen en `apps/api`, con el mismo manejo de errores de dominio que el resto de la API (nunca un 500 crudo)
- [x] Desde la pantalla de toma de pedidos, un pedido ya enviado a cocina se puede editar (agregar ítems) y cancelar (con motivo y autorización del encargado)
- [x] Prueba e2e de un pedido de "llevar" de punta a punta
- [x] Prueba e2e de un pedido de "delivery" de punta a punta
- [x] Prueba e2e de la secuencia completa: crear, confirmar, editar y cancelar un mismo pedido
- [x] CI en verde
- [x] Nota de traspaso escrita
