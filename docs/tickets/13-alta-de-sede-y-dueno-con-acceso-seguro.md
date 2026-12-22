# 13 — Alta de sede y dueño con acceso seguro

Etapa: 0 · Épica: E2-01

## Qué construir
Se crea una sede y su usuario dueño con Identity Platform y verificación en dos pasos; publica `local.creado`.

## Bloqueado por
- 08

## Estado
hecho

## Criterios de aceptación
- [x] Una sede nueva queda aislada de las demás desde su creación
- [x] El dueño no puede completar el acceso sin 2FA activo en Identity Platform
- [x] Se publica `local.creado` con su ficha en el catálogo de eventos
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
