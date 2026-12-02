# 07 — Sobre común de eventos y esquemas tipados

Etapa: 0 · Épica: E1-01

## Qué construir
Un tipo base para todo evento, con su sobre obligatorio, y el mecanismo para declarar cada evento nuevo con su esquema y un ejemplo válido.

## Bloqueado por
- 04

## Estado
ready-for-agent

## Criterios de aceptación
- [x] El sobre incluye `id_evento`, `tipo`, `version`, `id_local` (sede), `ocurrido_en` (UTC), `id_entidad`, `id_correlacion` y `actor`
- [x] Un evento sin un campo del sobre no compila (prueba de tipos con `@ts-expect-error`) ni valida (zod, en runtime)
- [x] Cambiar el contenido de un evento exige una versión nueva; queda documentado cómo conviven versiones antigua y nueva (comentario en `defineEvent.ts` + prueba con dos versiones reales)
- [x] Pruebas escritas desde estos criterios
- [ ] CI en verde (falta confirmar una corrida real tras este commit; el pipeline ya cubre build/lint/test/audit)
- [x] Nota de traspaso escrita
