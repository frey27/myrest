# 07 — Sobre común de eventos y esquemas tipados

Etapa: 0 · Épica: E1-01

## Qué construir
Un tipo base para todo evento, con su sobre obligatorio, y el mecanismo para declarar cada evento nuevo con su esquema y un ejemplo válido.

## Bloqueado por
- 04

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] El sobre incluye `id_evento`, `tipo`, `version`, `id_local` (sede), `ocurrido_en` (UTC), `id_entidad`, `id_correlacion` y `actor`
- [ ] Un evento sin un campo del sobre no compila ni valida
- [ ] Cambiar el contenido de un evento exige una versión nueva; queda documentado cómo conviven versiones antigua y nueva
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
