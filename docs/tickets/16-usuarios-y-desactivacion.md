# 16 — Usuarios y desactivación

Etapa: 0 · Épica: E2-03

## Qué construir
Alta, edición y desactivación de usuarios; al desactivar se cierran sus sesiones. Publica `usuario.creado` y `usuario.desactivado`.

## Bloqueado por
- 14

## Estado
hecho

## Criterios de aceptación
- [x] Un usuario desactivado no puede ejecutar ninguna acción aunque conserve una sesión abierta
- [x] Desactivar un usuario invalida de inmediato su sesión activa (no solo bloquea logins futuros)
- [x] Se publican `usuario.creado` y `usuario.desactivado`
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
