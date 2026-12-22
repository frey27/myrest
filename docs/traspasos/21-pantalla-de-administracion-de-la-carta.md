# Traspaso — Ticket 21: Pantalla de administración de la carta

## Qué se construyó
Primera pantalla de negocio real del proyecto (`apps/web/src/app/page.tsx`): lista de productos de la sede piloto, con buscador (filtra en el cliente, sin recargar), edición de precio en línea (clic en el precio → campo numérico → Enter/blur guarda vía `PATCH /productos/:id`) y botón "Marcar agotado"/"Reactivar" (`POST /productos/:id/agotado` / `/reponer`). Tema oscuro ya aprobado, objetivos táctiles de al menos 48px de alto.

Detrás, dos piezas de Carta que no existían (ver también el traspaso del ticket 32, que cubre la infraestructura compartida: arranque real de `apps/api`/`apps/web`, CORS, la pantalla "quién soy"):
- `listarProductos` (`modules/carta`), con filtro `buscar` (ILIKE por nombre).
- `GET /productos?buscar=` en `apps/api`, sin `exigirPermiso` — a diferencia de las rutas que escriben, ver la carta es algo que cualquier usuario activo de la sede necesita para trabajar.

## Pruebas
TDD en los tres niveles: `modules/carta` (listar, filtrar, aislamiento por sede), `apps/api` (la ruta HTTP), y `tests/e2e` (Playwright real, navegador real — decisión explícita del dueño, ver traspaso 32): editar un precio desde la pantalla y confirmarlo vía la API: editar un precio y confirmarlo por API; buscar filtra sin recargar; marcar agotado/reactivar cambia el estado sin salir de la lista.

## Decisiones de alcance, no inventado
- No incluye el panel de edición completo (variantes, extras, acompañamientos, estación) que describe el prompt de Figma original (`1b. Panel de edición de producto`) — los criterios de este ticket piden solo búsqueda, precio y agotado; ese panel más completo es trabajo aparte si/cuando se necesite.
- No incluye "+ Nuevo producto" ni importar CSV (eso ya lo cubre el ticket 22, con su propia lógica; falta la pantalla, no la lógica).
- Sin verificación de permiso más fina que `'editar_carta'` (ya existente desde el ticket 30) — ningún hallazgo nuevo de seguridad en este ticket.

## Pendiente
- Siguiente paso sugerido: ticket 29 (toma de pedidos), reutilizando `listarProductos`/la pantalla "quién soy" ya construidas en este turno.
