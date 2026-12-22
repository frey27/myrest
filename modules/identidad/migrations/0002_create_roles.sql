-- Roles y sus permisos (ticket 14). Un permiso es solo un nombre de acción
-- (p. ej. "cobrar", "anular_pedido"); cada módulo de negocio futuro define
-- los suyos — este módulo solo guarda la lista y la hace cumplir.
CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede_id uuid NOT NULL REFERENCES sedes(id),
  nombre text NOT NULL,
  permisos text[] NOT NULL DEFAULT '{}',
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, nombre),
  -- Soporta la llave foránea compuesta de usuarios.id_rol: un rol solo se
  -- puede referenciar junto con su propia sede, nunca con otra.
  UNIQUE (sede_id, id)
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
--
-- La llave foránea es compuesta (sede_id, id_rol) → roles(sede_id, id), no
-- solo id_rol → roles(id): así Postgres mismo rechaza asignar a un usuario
-- un rol de OTRA sede (la RLS no alcanza a impedirlo sola, porque la
-- verificación de llave foránea corre con los privilegios del dueño de la
-- tabla, sin pasar por las políticas de ninguna de las dos tablas).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS id_rol uuid;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_misma_sede FOREIGN KEY (sede_id, id_rol) REFERENCES roles (sede_id, id);

-- Permiso de columna, no de toda la tabla: hoy solo asignarRol() necesita
-- actualizar usuarios desde la aplicación. Tickets futuros (16: desactivar;
-- 17: PIN) agregan su propio GRANT de columna cuando agreguen la suya.
GRANT UPDATE (id_rol) ON usuarios TO myrest_app;
