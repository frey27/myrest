# 12 — Pruebas de contrato base y filtro de datos personales

Etapa: 0 · Épica: E1-07

## Qué construir
Una plantilla de pruebas de contrato para productor y receptor de eventos, más una prueba que revisa que ningún evento contenga datos personales.

## Bloqueado por
- 07

## Estado
hecho

## Criterios de aceptación
- [x] Un evento de ejemplo con DNI, teléfono, correo o nombre real en claro hace fallar la prueba
- [x] La prueba también falla si el evento no cumple el esquema versionado de su tipo
- [x] Todo módulo nuevo reutiliza esta plantilla para sus propias pruebas de contrato
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
