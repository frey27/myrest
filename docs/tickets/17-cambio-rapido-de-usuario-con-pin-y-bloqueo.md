# 17 — Cambio rápido de usuario con PIN y bloqueo

Etapa: 0 · Épica: E2-04

## Qué construir
En una terminal compartida se cambia de usuario con un PIN; tras el máximo de intentos fallidos se bloquea y se avisa al encargado. Publica `sesion.iniciada` y `pin.bloqueado`.

## Bloqueado por
- 16

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Con un PIN erróneo repetido se bloquea tras el máximo configurado; un PIN correcto no abre el usuario de otra sede
- [ ] El contador de intentos fallidos vive en PostgreSQL, no en memoria de la instancia de Cloud Run, para que no se resetee entre instancias o reinicios
- [ ] El bloqueo también limita por dispositivo, no solo por usuario, para que no se pueda bloquear la cuenta de otra persona a propósito
- [ ] El PIN se guarda con hash lento
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
