-- Cola de errores (ticket 10): un evento que agota sus reintentos termina
-- aquí en vez de perderse; se revisa y reprocesa a mano, nunca se descarta.
CREATE TABLE IF NOT EXISTS cola_errores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_evento uuid NOT NULL,
  id_local uuid NOT NULL,
  id_entidad text NOT NULL,
  tipo text NOT NULL,
  intentos int NOT NULL,
  error text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cola_errores_sin_resolver ON cola_errores (creado_en);

ALTER TABLE cola_errores ENABLE ROW LEVEL SECURITY;
ALTER TABLE cola_errores FORCE ROW LEVEL SECURITY;

CREATE POLICY cola_errores_worker ON cola_errores
  FOR ALL
  TO myrest_worker
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON cola_errores FROM PUBLIC;
GRANT SELECT, INSERT ON cola_errores TO myrest_worker;
