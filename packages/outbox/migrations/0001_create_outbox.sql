-- Salida confiable (outbox): el cambio de negocio y su evento se guardan
-- en la misma transacción (ticket 08). Un trabajador aparte publica los
-- pendientes a Pub/Sub y marca publicado_en solo tras la confirmación.
CREATE TABLE IF NOT EXISTS outbox_eventos (
  id_evento uuid PRIMARY KEY,
  id_local uuid NOT NULL,
  tipo text NOT NULL,
  version int NOT NULL,
  ocurrido_en timestamptz NOT NULL,
  id_entidad text NOT NULL,
  id_correlacion uuid NOT NULL,
  actor text NOT NULL,
  contenido jsonb NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  publicado_en timestamptz
);

CREATE INDEX IF NOT EXISTS outbox_eventos_pendientes ON outbox_eventos (creado_en) WHERE publicado_en IS NULL;

ALTER TABLE outbox_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_eventos FORCE ROW LEVEL SECURITY;

-- La aplicación solo puede insertar eventos de su propia sede (el mismo
-- patrón de set_config del ticket 03); nunca lee ni modifica el outbox.
CREATE POLICY outbox_insert_propia_sede ON outbox_eventos
  FOR INSERT
  TO myrest_app
  WITH CHECK (id_local = NULLIF(current_setting('app.sede_id', true), '')::uuid);

-- El trabajador que publica necesita ver y actualizar eventos de todas las
-- sedes; no es BYPASSRLS (eso lo dejaría saltarse RLS en cualquier tabla
-- futura), es una política explícita solo para esta tabla.
CREATE POLICY outbox_worker_lee_y_marca ON outbox_eventos
  FOR ALL
  TO myrest_worker
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON outbox_eventos FROM PUBLIC;
GRANT INSERT ON outbox_eventos TO myrest_app;
GRANT SELECT, UPDATE ON outbox_eventos TO myrest_worker;
