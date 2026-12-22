-- Roles de base de datos: la aplicación nunca se conecta con permiso de
-- saltarse RLS; solo el rol de migraciones lo tiene (docs/00-decisiones-que-prevalecen.md
-- y ticket 03). Este archivo lo corren, cada uno por su cuenta y en
-- paralelo, los `before()` de varios archivos de prueba a la vez contra el
-- mismo Postgres (en CI, donde todos comparten el servicio de Postgres del
-- workflow) — "IF NOT EXISTS" no es atómico: dos sesiones pueden ver que el
-- rol no existe antes de que cualquiera confirme su CREATE. Según el
-- momento exacto en que coincidan, Postgres lanza "role ya existe"
-- (duplicate_object, el chequeo propio de CREATE ROLE) o un choque directo
-- del índice único de pg_authid (unique_violation) — se atrapan los dos.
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
