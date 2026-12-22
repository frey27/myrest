# 23 — Crear pedido y agregar ítems

Etapa: 1 · Épica: E4-01

## Qué construir
Módulo Pedidos. Se abre un pedido por canal (salón, llevar, delivery): número correlativo por sede y día, mesa (salón), cliente opcional, líneas con producto, variante elegida, cantidad y nota. Cada línea copia nombre y precio del producto al momento de agregarlo. Un producto marcado agotado se rechaza. Crear con la misma clave de idempotencia dos veces devuelve el mismo pedido, sin duplicar. Publica `pedido.creado`.

## Bloqueado por
- 20

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Cambiar el precio en la carta después de crear el pedido no altera las líneas ya copiadas
- [ ] Un producto marcado agotado se rechaza al intentar agregarlo (sin PIN)
- [ ] El número de pedido es correlativo por sede y por día, no global
- [ ] Repetir la creación con la misma clave de idempotencia devuelve el mismo pedido sin duplicar
- [ ] Un pedido de canal delivery exige dirección, zona y teléfono
- [ ] Se publica `pedido.creado` con el responsable
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
