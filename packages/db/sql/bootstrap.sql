-- Roles de base de datos: la aplicación nunca se conecta con permiso de
-- saltarse RLS; solo el rol de migraciones lo tiene (docs/00-decisiones-que-prevalecen.md
-- y ticket 03). Correr una sola vez por base, como superusuario.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'myrest_migrator') THEN
    CREATE ROLE myrest_migrator LOGIN PASSWORD 'myrest_migrator_local' BYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'myrest_app') THEN
    CREATE ROLE myrest_app LOGIN PASSWORD 'myrest_app_local' NOBYPASSRLS;
  END IF;
  -- El trabajador en segundo plano (ticket 08: publica el outbox) no tiene
  -- BYPASSRLS; su acceso cruzado-de-sede se da por políticas explícitas
  -- tabla por tabla, nunca por saltarse RLS en general.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'myrest_worker') THEN
    CREATE ROLE myrest_worker LOGIN PASSWORD 'myrest_worker_local' NOBYPASSRLS;
  END IF;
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
