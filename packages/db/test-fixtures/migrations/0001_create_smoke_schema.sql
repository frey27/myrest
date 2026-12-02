-- Fixture de prueba del ticket 03: no es un módulo real, solo demuestra el
-- patrón (esquema propio, sede_id, RLS) que cada módulo de negocio seguirá
-- con sus propias tablas.
CREATE SCHEMA IF NOT EXISTS smoke;

CREATE TABLE IF NOT EXISTS smoke.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede_id uuid NOT NULL,
  valor text NOT NULL
);

ALTER TABLE smoke.items ENABLE ROW LEVEL SECURITY;
-- FORCE para que ni siquiera el dueño de la tabla (el rol de migraciones)
-- la lea sin RLS por accidente; solo BYPASSRLS explícito la salta.
ALTER TABLE smoke.items FORCE ROW LEVEL SECURITY;

-- NULLIF: una vez que app.sede_id se usó alguna vez en la conexión, Postgres
-- la deja en '' (no NULL) al expirar el SET LOCAL; sin esto el cast a uuid
-- fallaría en vez de simplemente no igualar ninguna fila.
CREATE POLICY sede_isolation ON smoke.items
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON smoke.items FROM PUBLIC;
GRANT USAGE ON SCHEMA smoke TO myrest_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON smoke.items TO myrest_app;
