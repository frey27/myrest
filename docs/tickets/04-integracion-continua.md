# 04 — Integración continua

Etapa: 0 · Épica: E0-04

## Qué construir
Pipeline de GitHub Actions que corre en cada cambio y bloquea la fusión si falla cualquier verificación obligatoria.

## Bloqueado por
- 02, 03

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Un cambio que rompe una prueba (de build, lint, tipos, arquitectura o contrato) queda bloqueado en un cambio de ejemplo (verificado localmente con los mismos comandos del pipeline; ver nota de traspaso)
- [x] Corre análisis automático de vulnerabilidades de dependencias (`npm audit --audit-level=high`)
- [ ] Ninguna rama se fusiona a principal si alguna verificación obligatoria falla (pendiente: requiere activar "required status checks" en la configuración del repo de GitHub — una decisión tuya, no de código; ver nota de traspaso)
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde (corrida real confirmada en GitHub Actions)
- [x] Nota de traspaso escrita
