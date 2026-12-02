# 12 — Pruebas de contrato base y filtro de datos personales

Etapa: 0 · Épica: E1-07

## Qué construir
Una plantilla de pruebas de contrato para productor y receptor de eventos, más una prueba que revisa que ningún evento contenga datos personales.

## Bloqueado por
- 07

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un evento de ejemplo con DNI, teléfono, correo o nombre real en claro hace fallar la prueba
- [ ] La prueba también falla si el evento no cumple el esquema versionado de su tipo
- [ ] Todo módulo nuevo reutiliza esta plantilla para sus propias pruebas de contrato
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
