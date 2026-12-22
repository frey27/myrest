# 21 — Pantalla de administración de la carta

Etapa: 1 · Épica: E3-03

## Qué construir
Lista de productos con búsqueda, edición rápida de precio y botón de agotado, usable en tablet (1280×800). Sigue el diseño aprobado en `prompts/frontend/etapa-1-carta-y-pedidos.md` (tema oscuro, logo real, tipografía Bebas Neue para precios).

## Bloqueado por
- 20

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Prueba de extremo a extremo: editar un precio desde la pantalla y verlo reflejado al consultar la API
- [ ] Buscar un producto por nombre filtra la lista sin recargar la página
- [ ] El botón de agotado cambia el estado del producto sin salir de la lista
- [ ] Usable con el dedo en una pantalla de 1280×800 (objetivos táctiles de tamaño adecuado)
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
