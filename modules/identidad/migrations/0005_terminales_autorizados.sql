-- Sin esto, id_terminal es un campo del mensaje sin autenticar: un
-- atacante podía rotarlo en cada intento y el bloqueo de pin_intentos
-- nunca se activaba, porque cada id nuevo empezaba su contador en cero
-- (hallazgo de la revisión de seguridad automática). Una terminal debe
-- existir aquí (un administrador la autorizó, docs/referencia/03-...,
-- sección 3, regla 4) antes de que cualquier intento de PIN cuente.
CREATE TABLE IF NOT EXISTS terminales_autorizados (
  sede_id uuid NOT NULL REFERENCES sedes(id),
  id_terminal text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id, id_terminal)
);

ALTER TABLE terminales_autorizados ENABLE ROW LEVEL SECURITY;
ALTER TABLE terminales_autorizados FORCE ROW LEVEL SECURITY;

CREATE POLICY terminales_autorizados_propia_sede ON terminales_autorizados
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON terminales_autorizados FROM PUBLIC;
GRANT SELECT, INSERT ON terminales_autorizados TO myrest_app;

-- pin_intentos solo puede contar sobre una terminal que de verdad exista en
-- el registro de autorizadas, no sobre cualquier string que mande el
-- cliente.
ALTER TABLE pin_intentos ADD CONSTRAINT pin_intentos_terminal_autorizada
  FOREIGN KEY (sede_id, id_terminal) REFERENCES terminales_autorizados (sede_id, id_terminal);
