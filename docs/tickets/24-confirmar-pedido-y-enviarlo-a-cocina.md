# 24 — Confirmar pedido y enviarlo a cocina

Etapa: 1 · Épica: E4-02

## Qué construir
Al confirmar un pedido (según el parámetro "cuándo pasa a cocina": al ordenar, al pagar o manual) se calculan en el servidor el subtotal, el descuento y el total, y se publica `pedido.confirmado` con la copia completa de las líneas — exactamente los campos que trae el catálogo de eventos (`id_producto`, `nombre`, `cantidad`, `precio unitario`, `notas` por línea, más `subtotal`/`descuento`/`total`), para que Cocina e Impresión no necesiten consultar a Pedidos.

## Bloqueado por
- 23

## Estado
hecho, con una pregunta abierta sin resolver (ver "Pendiente, no inventado" abajo)

## Criterios de aceptación
- [x] El total y el descuento se calculan en el servidor; un total enviado por el cliente se ignora
- [x] `pedido.confirmado` trae todos los datos de cada línea (`id_producto`, `nombre`, `cantidad`, `precio unitario`, `notas`) sin que el receptor deba consultar a Pedidos
- [x] El pedido pasa a cocina según el parámetro configurado (al ordenar, al pagar o manual)
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita

## Pendiente, no inventado
El ticket original (y la sección 4/7 de `docs/referencia/03-mvp-modulos-y-reglas.md`) dice que "un combo se descompone al enviarlo a cocina: cada componente va a la estación que le corresponde" y que Cocina "crea una tarea por estación con sus líneas; un combo se divide por componente". Pero **ni el catálogo de eventos documenta de dónde sale esa descomposición**: `pedido.confirmado` (fila "Pedidos" del catálogo) no incluye estación ni componentes por línea, y ningún evento de Carta publica la estructura de un combo (`combo_componentes` es una tabla interna de Carta, nunca expuesta). Pedidos no puede conocer los componentes de un combo sin una consulta cruzada prohibida (regla 2 de `CLAUDE.md`); Cocina tampoco, con solo su tabla de ruteo por producto/categoría. Este ticket construye `pedido.confirmado` tal como lo documenta el catálogo (sin descomposición de combos); la descomposición queda pendiente de una decisión explícita del dueño: ampliar el contenido de un evento (¿cuál?) para llevar la estructura del combo, o resolverlo de otra forma. No se inventa aquí.
