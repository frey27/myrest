-- Desactivar conserva el historial, nunca se borra (sección 3 de
-- docs/referencia/03-mvp-modulos-y-reglas.md, regla 7): por eso es un
-- booleano, no un DELETE.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true;

-- Permiso de columna, mínimo necesario (mismo criterio del ticket 14 para
-- id_rol): solo desactivarUsuario() necesita tocar "activo" hoy.
GRANT UPDATE (activo) ON usuarios TO myrest_app;
