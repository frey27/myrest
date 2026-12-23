-- Ticket 39: catálogo editable de motivos de incidencia (devoluciones,
-- demoras, errores — docs/referencia/03-mvp-modulos-y-reglas.md, sección 7).

CREATE TABLE IF NOT EXISTS motivos_incidencia (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  texto text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  UNIQUE (sede_id, id)
);

ALTER TABLE motivos_incidencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE motivos_incidencia FORCE ROW LEVEL SECURITY;
CREATE POLICY motivos_incidencia_propia_sede ON motivos_incidencia
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON motivos_incidencia FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON motivos_incidencia TO myrest_app;
