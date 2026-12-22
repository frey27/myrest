# 31 — Armazón de apps/web

Etapa: 1 · Épica: (no está en `docs/referencia/07-tickets-originales.md`; infraestructura de frontend que los tickets 21/29 dan por existente)

## Qué construir
Proyecto Next.js (App Router) en `apps/web`, instalable como PWA (manifest + service worker), con el tema oscuro ya aprobado (negro, amarillo `#FACC15`, Bebas Neue/Inter, logo real). Sin pantallas de negocio todavía — solo el esqueleto donde se van a montar los tickets 21 y 29.

Next.js no encaja en el grafo de referencias compuestas de TypeScript (`tsc -b`) que usa el resto del monorepo: tiene su propio compilador y su propio `tsconfig`. Queda fuera de `tsc -b` y se construye/verifica con sus propios scripts (`next build` ya hace el chequeo de tipos de la app).

## Bloqueado por
- ninguno (no depende de ningún módulo de negocio todavía)

## Estado
hecho

## Criterios de aceptación
- [x] `next build` compila sin errores
- [x] `manifest.json` tiene los campos mínimos para instalarse (`name`, `icons` en 192/512, `start_url`, `display: standalone`)
- [x] Un service worker se registra y queda activo
- [x] La página raíz usa el tema aprobado (fondo oscuro, logo real, tipografías)
- [x] Pruebas escritas desde estos criterios (validación del manifest y presencia del service worker; `next build` cubre la compilación)
- [x] CI en verde
- [x] Nota de traspaso escrita
