# 24 — Confirmar pedido y enviarlo a cocina

Etapa: 1 · Épica: E4-02

## Qué construir
Al confirmar un pedido (según el parámetro "cuándo pasa a cocina": al ordenar, al pagar o manual) se calculan en el servidor los totales y el descuento, y se publica `pedido.confirmado` con la copia completa de las líneas, para que Cocina e Impresión no necesiten consultar a Pedidos.

## Bloqueado por
- 23

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] El total y el descuento se calculan en el servidor; un total enviado por el cliente se ignora
- [ ] `pedido.confirmado` trae todos los datos de cada línea (producto, variante, cantidad, precio, estación) sin que el receptor deba consultar a Pedidos
- [ ] El pedido pasa a cocina según el parámetro configurado (al ordenar, al pagar o manual)
- [ ] Un combo se descompone en sus componentes, cada uno con su estación, dentro del mismo evento
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
