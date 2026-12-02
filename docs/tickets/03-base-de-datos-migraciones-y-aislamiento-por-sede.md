# 03 — Base de datos, migraciones por módulo y aislamiento por sede

Etapa: 0 · Épica: E0-03

## Qué construir
PostgreSQL con un esquema por módulo y migraciones propias de cada uno; toda tabla con datos de sede lleva `sede_id` y una política RLS que aísla sus filas.

## Bloqueado por
- 01

## Estado
ready-for-agent

## Criterios de aceptación
- [ ] Con dos sedes de ejemplo, una consulta de la sede A nunca devuelve filas de la sede B, ni con el filtro olvidado en el código
- [ ] El contexto de sede se fija con `SET LOCAL` dentro de la transacción de cada solicitud, nunca con `SET` de sesión, para que una conexión reciclada del pool no herede la sede de la solicitud anterior
- [ ] Una consulta ejecutada con el rol de aplicación sin `sede_id` fijado devuelve cero filas en vez de datos de todas las sedes
- [ ] Una prueba de escritura y una de borrado (no solo lectura) confirman que la sede A no puede modificar ni eliminar filas de la sede B
- [ ] El rol de aplicación no tiene permiso de saltarse RLS; solo el rol de migraciones lo tiene
- [ ] Pruebas escritas desde estos criterios
- [ ] CI en verde
- [ ] Nota de traspaso escrita
