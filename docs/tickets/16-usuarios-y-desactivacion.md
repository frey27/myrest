# 16 — Usuarios y desactivación

Etapa: 0 · Épica: E2-03

## Qué construir
Alta, edición y desactivación de usuarios; al desactivar se cierran sus sesiones. Publica `usuario.creado` y `usuario.desactivado`.

## Bloqueado por
- 14

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Un usuario desactivado no puede ejecutar ninguna acción aunque conserve una sesión abierta
- [ ] Desactivar un usuario invalida de inmediato su sesión activa (no solo bloquea logins futuros)
- [ ] Se publican `usuario.creado` y `usuario.desactivado`
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
