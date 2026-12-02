# 03 — Base de datos, migraciones por módulo y aislamiento por sede

Etapa: 0 · Épica: E0-03

## Qué construir
PostgreSQL con un esquema por módulo y migraciones propias de cada uno; toda tabla con datos de sede lleva `sede_id` y una política RLS que aísla sus filas.

## Bloqueado por
- 01

## Estado
ready-for-agent

## Criterios de aceptación
- [x] Con dos sedes de ejemplo, una consulta de la sede A nunca devuelve filas de la sede B, ni con el filtro olvidado en el código
- [x] El contexto de sede se fija con `SET LOCAL` dentro de la transacción de cada solicitud, nunca con `SET` de sesión, para que una conexión reciclada del pool no herede la sede de la solicitud anterior
- [x] Una consulta ejecutada con el rol de aplicación sin `sede_id` fijado devuelve cero filas en vez de datos de todas las sedes
- [x] Una prueba de escritura y una de borrado (no solo lectura) confirman que la sede A no puede modificar ni eliminar filas de la sede B
- [x] El rol de aplicación no tiene permiso de saltarse RLS; solo el rol de migraciones lo tiene
- [x] Pruebas escritas desde estos criterios
- [ ] CI en verde (pendiente: la pipeline la crea el ticket 04; por ahora `build`/`lint`/`test` quedan verdes en local, con Postgres real en un contenedor efímero autogestionado)
- [x] Nota de traspaso escrita
