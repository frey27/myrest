# 19 — Categorías y productos

Etapa: 1 · Épica: E3-01

## Qué construir
Módulo Carta. Categorías (nombre, orden de aparición) y productos de una sede: nombre, descripción corta, precio en céntimos, categoría, estado (activo/agotado/oculto), estación de preparación, afectación al IGV, código autogenerado y secuencial por sede. Variantes excluyentes (ej. tamaño) y complementos: acompañamientos incluidos que siguen la estación del producto principal, y extras opcionales con costo adicional, ambos multi-seleccionables entre sí (a diferencia de las variantes). Oferta con descuento automático (porcentaje o monto). Combos como producto compuesto por componentes, cada uno con su propia estación. Publica `producto.creado` y `producto.actualizado` con el valor anterior cuando cambia precio o IGV.

## Bloqueado por
- 18

## Estado
hecho

## Criterios de aceptación
- [x] Un producto o categoría de la sede A no aparece en la carta de la sede B
- [x] El código de producto se genera solo, secuencial por sede; no se puede escribir a mano
- [x] Cambiar el precio o el IGV de un producto publica `producto.actualizado` con el valor anterior y el nuevo
- [x] Un combo se guarda con sus componentes y la estación de cada componente
- [x] Marcar un producto "en oferta" exige un descuento (porcentaje o monto); sin eso se rechaza
- [x] Las variantes de un producto son excluyentes (una sola al vender); los extras con costo son multi-seleccionables
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
