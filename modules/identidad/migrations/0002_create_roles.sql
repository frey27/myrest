-- Roles y sus permisos (ticket 14). Un permiso es solo un nombre de acción
-- (p. ej. "cobrar", "anular_pedido"); cada módulo de negocio futuro define
-- los suyos — este módulo solo guarda la lista y la hace cumplir.
CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede_id uuid NOT NULL REFERENCES sedes(id),
  nombre text NOT NULL,
  permisos text[] NOT NULL DEFAULT '{}',
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, nombre)
);

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;

CREATE POLICY roles_propia_sede ON roles
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON roles FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON roles TO myrest_app;

-- Un usuario sin rol asignado no tiene ningún permiso (se trata igual que
-- "rol no encontrado" en verificarPermiso), por eso es nullable y no exige
-- backfill de los usuarios creados antes de este ticket.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS id_rol uuid REFERENCES roles(id);
GRANT UPDATE ON usuarios TO myrest_app;
