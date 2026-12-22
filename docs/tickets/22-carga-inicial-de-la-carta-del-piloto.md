# 22 — Carga inicial de la carta del piloto

Etapa: 1 · Épica: E3-04

## Qué construir
Importar la carta de una sede desde un archivo CSV, con vista previa de cada fila (lista para importar o con error) y lista de errores antes de confirmar. Ver pantalla aprobada en `prompts/frontend/etapa-1-carta-y-pedidos.md`.

## Bloqueado por
- 19

## Estado
hecho

Resuelto (2026-12-22): se usa `docs/carta-las-nieves.md` (26 productos, 5 categorías) como la carta real a cargar en el piloto, no las 13 categorías del sitio web. Decisión del dueño: la carta es editable desde el día uno (se pueden crear categorías y agregar productos en cualquier momento, tickets 19/21), así que no hace falta esperar a confirmar el menú "definitivo" antes de abrir — se ajusta cuando se presente el MVP si hace falta.

## Criterios de aceptación
- [x] Un CSV con una fila errónea no carga ningún producto y dice cuál es la fila y el error
- [x] La vista previa muestra el estado de cada fila (lista para importar / con error) antes de confirmar
- [x] Confirmar con todas las filas válidas crea las categorías y productos nuevos
- [x] Repetir la misma importación no duplica categorías ni productos
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
