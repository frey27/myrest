# 29 — Pantalla de toma de pedidos

Etapa: 1 · Épica: E4-07

## Qué construir
Pantalla de caja/mesero en PWA: elegir productos, ver el pedido en curso y confirmarlo; usable en tablet (1280×800) y con poca conexión (reintenta al volver). Sigue el diseño aprobado en `prompts/frontend/etapa-1-carta-y-pedidos.md`.

## Bloqueado por
- 25

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Prueba de extremo a extremo: un pedido de salón completo desde la pantalla hasta `pedido.creado` y `pedido.confirmado`
- [ ] Si se pierde la conexión al enviar, la pantalla reintenta sola al recuperarla sin duplicar el pedido (se apoya en la idempotencia del ticket 23)
- [ ] Usable con el dedo en una pantalla de 1280×800
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
