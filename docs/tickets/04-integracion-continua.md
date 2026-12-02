# 04 — Integración continua

Etapa: 0 · Épica: E0-04

## Qué construir
Pipeline de GitHub Actions que corre en cada cambio y bloquea la fusión si falla cualquier verificación obligatoria.

## Bloqueado por
- 02, 03

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un cambio que rompe una prueba (de build, lint, tipos, arquitectura o contrato) queda bloqueado en un cambio de ejemplo
- [ ] Corre análisis automático de vulnerabilidades de dependencias
- [ ] Ninguna rama se fusiona a principal si alguna verificación obligatoria falla
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
