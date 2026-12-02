# Etapa 0 — Base

Épicas de referencia: E0, E1, E2 (`docs/referencia/07-tickets-originales.md`).

## Objetivo
Repo monorepo, CI en GitHub Actions, prueba de arquitectura, Terraform (Cloud Run, Cloud SQL, Pub/Sub, Secret Manager, Cloud Storage; sin Redis/Armor), entorno local con un comando, núcleo de eventos (outbox, Pub/Sub, idempotencia), Identidad: sede, usuarios, roles editables, PIN, parámetros.

## Requisitos
Los de las épicas indicadas, más las reglas de `CLAUDE.md` y las erratas de `docs/00-decisiones-que-prevalecen.md`.

## Pruebas obligatorias
- Una importación prohibida entre módulos rompe el build
- RLS: una sesión de una sede no lee ni escribe otra (batería por endpoint)
- Evento duplicado no duplica efectos
- Evento con dato personal hace fallar la prueba
- PIN: hash lento, intentos máximos y bloqueo, caduca por inactividad
- Todo evento lleva actor

## Revisión al cerrar la etapa
Ejecutar `/review-stage 0` (cuatro revisores) y dejar CI en verde. Corregir hallazgos críticos antes de aceptar.

## Criterio de salida
CI verde; `terraform plan` limpio; entorno de prueba con verificación de salud; login y cambio rápido por PIN funcionando.

## Aceptación
El autor prueba a mano en las tablets y confirma. Luego, nota de traspaso a la etapa 1.
