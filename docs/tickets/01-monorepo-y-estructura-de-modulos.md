# 01 — Monorepo y estructura de módulos

Etapa: 0 · Épica: E0-01

## Qué construir
Repositorio único con carpetas para las tres piezas desplegables (API, tiempo real, trabajador), la PWA y un paquete por módulo de negocio del MVP, con límites claros entre piezas y módulos desde el primer commit.

## Bloqueado por
- Ninguno

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Desde la raíz funcionan `build`, `lint` y `test`
- [x] `test` corre y pasa con una prueba de ejemplo por pieza
- [x] Carpetas separadas para las 3 piezas desplegables, la web y un paquete por módulo, sin dependencias circulares entre ellas
- [x] Versión de Node, gestor de paquetes y configuración de TypeScript fijadas y compartidas
- [x] Pruebas escritas desde estos criterios
- [ ] CI en verde (pendiente: la pipeline la crea el ticket 04; por ahora `build`/`lint`/`test` quedan verdes en local)
- [x] Nota de traspaso escrita
