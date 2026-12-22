-- Identidad es dueño de "sedes" y "usuarios" (regla 2 de CLAUDE.md): ningún
-- otro módulo las consulta directamente, solo por contrato público o evento
-- (ticket 13). "usuarios" se amplía en tickets futuros (14 roles, 16 alta
-- genérica y desactivación, 17 PIN) sin cambiar lo que este ticket crea.
CREATE TABLE IF NOT EXISTS sedes (
  id uuid PRIMARY KEY,
  nombre text NOT NULL,
  ruc text,
  zona_horaria text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sedes ENABLE ROW LEVEL SECURITY;
ALTER TABLE sedes FORCE ROW LEVEL SECURITY;

-- Una sede solo ve su propia fila: su identificador es su propia sede_id.
CREATE POLICY sede_propia ON sedes
  USING (id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON sedes FROM PUBLIC;
GRANT SELECT, INSERT ON sedes TO myrest_app;

-- No guarda correo ni nombre real (regla 6: sin datos personales en el
-- núcleo): "alias" es el seudónimo que el sistema muestra en pantalla, y la
-- identidad real (correo, contraseña, 2FA) la resuelve Identity Platform,
-- referenciada aquí solo por su id opaco (id_proveedor_identidad).
CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede_id uuid NOT NULL REFERENCES sedes(id),
  alias text NOT NULL,
  id_proveedor_identidad text NOT NULL,
  mfa_activo boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios FORCE ROW LEVEL SECURITY;

CREATE POLICY usuarios_propia_sede ON usuarios
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON usuarios FROM PUBLIC;
GRANT SELECT, INSERT ON usuarios TO myrest_app;
