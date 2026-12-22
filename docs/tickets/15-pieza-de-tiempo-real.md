# 15 — Pieza de Tiempo real

Etapa: 0 · Épica: E1-06

## Qué construir
Las pantallas abiertas de una sede reciben avisos de los eventos que les interesan, solo de su sede, autenticadas contra el sistema de roles y permisos; si se pierde la conexión, al volver recuperan lo que se perdieron.

## Bloqueado por
- 14

## Estado
hecho

## Criterios de aceptación
- [x] Una pantalla de la sede A no recibe avisos de la sede B
- [x] Al conectarse o reconectarse, la pantalla revalida su sesión y su sede contra Identidad antes de unirse a sus salas; no reutiliza una membresía en caché sin revalidar
- [x] Tras una desconexión simulada, el estado se recupera pidiéndolo a la API; no depende de haber oído todo por el socket
- [x] Pruebas escritas desde estos criterios
- [x] CI en verde
- [x] Nota de traspaso escrita
