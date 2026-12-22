-- Ticket 18: ningún valor de la tabla de parámetros del MVP
-- (docs/referencia/03-mvp-modulos-y-reglas.md, sección 13) queda escrito a
-- mano en el código de negocio — se guarda aquí, por sede, y el código solo
-- documenta el "por defecto" al leer, nunca lo usa directo como constante.
CREATE TABLE IF NOT EXISTS parametros (
  sede_id uuid NOT NULL REFERENCES sedes(id),
  clave text NOT NULL,
  valor jsonb NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id, clave)
);

ALTER TABLE parametros ENABLE ROW LEVEL SECURITY;
ALTER TABLE parametros FORCE ROW LEVEL SECURITY;

CREATE POLICY parametros_propia_sede ON parametros
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON parametros FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON parametros TO myrest_app;

-- Cada sede tiene su lista de módulos activos (regla 6 de la sección 3: un
-- módulo apagado por plan rechaza sus operaciones). Sin fila para un
-- módulo, se considera activo — apagar es la excepción explícita, no al
-- revés, porque el piloto arranca con todos los módulos de su plan activos.
CREATE TABLE IF NOT EXISTS modulos_activos (
  sede_id uuid NOT NULL REFERENCES sedes(id),
  modulo text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id, modulo)
);

ALTER TABLE modulos_activos ENABLE ROW LEVEL SECURITY;
ALTER TABLE modulos_activos FORCE ROW LEVEL SECURITY;

CREATE POLICY modulos_activos_propia_sede ON modulos_activos
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON modulos_activos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON modulos_activos TO myrest_app;
