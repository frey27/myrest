# 22 — Carga inicial de la carta del piloto

Etapa: 1 · Épica: E3-04

## Qué construir
Importar la carta de una sede desde un archivo CSV, con vista previa de cada fila (lista para importar o con error) y lista de errores antes de confirmar. Ver pantalla aprobada en `prompts/frontend/etapa-1-carta-y-pedidos.md`.

## Bloqueado por
- 19

## Estado
needs-info

Pendiente: `docs/carta-las-nieves.md` trae 26 productos en 5 categorías como semilla de prueba, pero el sitio real de la pollería (pollerialasnieves.com) muestra 13 categorías. No está confirmado cuál es la carta definitiva a importar en el piloto — construir el mecanismo de importación con la semilla de prueba; preguntar al dueño antes de usarlo para cargar la carta real.

## Criterios de aceptación
- [ ] Un CSV con una fila errónea no carga ningún producto y dice cuál es la fila y el error
- [ ] La vista previa muestra el estado de cada fila (lista para importar / con error) antes de confirmar
- [ ] Confirmar con todas las filas válidas crea las categorías y productos nuevos
- [ ] Repetir la misma importación no duplica categorías ni productos
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
