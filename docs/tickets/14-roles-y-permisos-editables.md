# 14 — Roles y permisos editables

Etapa: 0 · Épica: E2-02

## Qué construir
Roles de fábrica (dueño, encargado, cajero, cocinero, motorizado, portero) y roles propios con permisos a elección; el servidor niega toda acción sin permiso. Publica `rol.actualizado`.

## Bloqueado por
- 13

## Estado
hecho

## Criterios de aceptación
- [x] Un cajero sin permiso de anular recibe rechazo (403) al llamar a la API, aunque la pantalla no oculte el botón
- [x] Cada acción protegida verifica el permiso vigente en el servidor en cada petición, nunca solo en el cliente
- [x] Se publica `rol.actualizado` al cambiar un rol
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
