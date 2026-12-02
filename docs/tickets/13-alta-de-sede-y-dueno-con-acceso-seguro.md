# 13 — Alta de sede y dueño con acceso seguro

Etapa: 0 · Épica: E2-01

## Qué construir
Se crea una sede y su usuario dueño con Identity Platform y verificación en dos pasos; publica `local.creado`.

## Bloqueado por
- 08

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Una sede nueva queda aislada de las demás desde su creación
- [ ] El dueño no puede completar el acceso sin 2FA activo en Identity Platform
- [ ] Se publica `local.creado` con su ficha en el catálogo de eventos
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
