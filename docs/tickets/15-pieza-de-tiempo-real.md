# 15 — Pieza de Tiempo real

Etapa: 0 · Épica: E1-06

## Qué construir
Las pantallas abiertas de una sede reciben avisos de los eventos que les interesan, solo de su sede, autenticadas contra el sistema de roles y permisos; si se pierde la conexión, al volver recuperan lo que se perdieron.

## Bloqueado por
- 14

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Una pantalla de la sede A no recibe avisos de la sede B
- [ ] Al conectarse o reconectarse, la pantalla revalida su sesión y su sede contra Identidad antes de unirse a sus salas; no reutiliza una membresía en caché sin revalidar
- [ ] Tras una desconexión simulada, el estado se recupera pidiéndolo a la API; no depende de haber oído todo por el socket
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
