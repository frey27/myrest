# 18 — Tabla de parámetros por sede y módulos activos

Etapa: 0 · Épica: E2-05

## Qué construir
Cada valor de la tabla de parámetros del MVP se guarda por sede y se edita desde una pantalla; cada sede tiene su lista de módulos activos.

## Bloqueado por
- 14

## Estado
hecho (los valores de los parámetros que no usa ningún código todavía quedan `needs-info` — ver traspaso)

## Criterios de aceptación
- [x] Cambiar un parámetro en una sede no cambia otra
- [x] Apagar el módulo de Delivery en una sede quita sus rutas y pantallas, sin alterar la configuración de otras sedes (el mecanismo genérico está probado; Delivery mismo no existe todavía como módulo — ver traspaso)
- [x] Ningún valor de la tabla de parámetros queda escrito a mano en el código
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
