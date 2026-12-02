-- Receptor idempotente (ticket 09): un consumidor registra los id_evento
-- que ya procesó; un reenvío del mismo evento al mismo consumidor se
-- descarta. La clave incluye el consumidor: dos consumidores distintos
-- procesan el mismo evento de forma independiente.
CREATE TABLE IF NOT EXISTS eventos_procesados (
  consumidor text NOT NULL,
  id_evento uuid NOT NULL,
  procesado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumidor, id_evento)
);

ALTER TABLE eventos_procesados ENABLE ROW LEVEL SECURITY;
ALTER TABLE eventos_procesados FORCE ROW LEVEL SECURITY;

-- Bookkeeping de entrega, no dato de negocio por sede: el trabajador que
-- consume eventos (mismo rol del ticket 08) es el único que la usa.
CREATE POLICY eventos_procesados_worker ON eventos_procesados
  FOR ALL
  TO myrest_worker
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON eventos_procesados FROM PUBLIC;
GRANT SELECT, INSERT ON eventos_procesados TO myrest_worker;
