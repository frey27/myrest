-- Roles de base de datos: la aplicación nunca se conecta con permiso de
-- saltarse RLS; solo el rol de migraciones lo tiene (docs/00-decisiones-que-prevalecen.md
-- y ticket 03). Este archivo lo corren, cada uno por su cuenta y en
-- paralelo, los `before()` de varios archivos de prueba a la vez contra el
-- mismo Postgres (en CI, donde todos comparten el servicio de Postgres del
-- workflow). Dos sesiones concurrentes chocan de formas distintas según el
-- momento exacto: "role ya existe" (duplicate_object) o el índice único de
-- pg_authid (unique_violation) en el CREATE ROLE, o "tuple concurrently
-- updated" en el GRANT sobre pg_database más abajo. En vez de atrapar cada
-- forma de choque una por una, todo el archivo corre bajo un advisory lock
-- que serializa ejecuciones concurrentes de principio a fin — ninguna
-- sentencia de aquí abajo puede chocar con otra ejecución de este mismo
-- archivo si nunca corren a la vez.
--
-- El lock por sí solo no basta: sin un BEGIN/COMMIT explícito, todo este
-- script es una sola transacción implícita que recién confirma sus cambios
-- al terminar — después de que pg_advisory_unlock ya liberó el lock. Una
-- segunda sesión podía entonces tomar el lock y correr su propio GRANT
-- antes de que el primero confirmara el suyo, chocando igual ("tuple
-- concurrently updated") pese al lock. Por eso el COMMIT va antes del
-- unlock, no después.
SELECT pg_advisory_lock(hashtext('myrest_bootstrap'));

BEGIN;

DO $$
BEGIN
  CREATE ROLE myrest_migrator LOGIN PASSWORD 'myrest_migrator_local' BYPASSRLS;
EXCEPTION WHEN duplicate_object OR unique_violation THEN
  NULL;
END
$$;
DO $$
BEGIN
  CREATE ROLE myrest_app LOGIN PASSWORD 'myrest_app_local' NOBYPASSRLS;
EXCEPTION WHEN duplicate_object OR unique_violation THEN
  NULL;
END
$$;
-- El trabajador en segundo plano (ticket 08: publica el outbox) no tiene
-- BYPASSRLS; su acceso cruzado-de-sede se da por políticas explícitas tabla
-- por tabla, nunca por saltarse RLS en general.
DO $$
BEGIN
  CREATE ROLE myrest_worker LOGIN PASSWORD 'myrest_worker_local' NOBYPASSRLS;
EXCEPTION WHEN duplicate_object OR unique_violation THEN
  NULL;
END
$$;

-- El nombre de la base cambia entre entornos (base de prueba, base de
-- desarrollo); se toma de current_database(), nunca escrito a mano.
DO $$
BEGIN
  EXECUTE format('GRANT CREATE ON DATABASE %I TO myrest_migrator', current_database());
END
$$;
-- Postgres 15+ ya no da CREATE en el esquema "public" a PUBLIC por defecto;
-- el runner de migraciones guarda ahí su tabla de control (_migrations).
GRANT CREATE ON SCHEMA public TO myrest_migrator;

COMMIT;

SELECT pg_advisory_unlock(hashtext('myrest_bootstrap'));
