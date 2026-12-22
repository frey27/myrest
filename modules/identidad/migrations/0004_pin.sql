-- Ticket 17: cambio rápido de usuario con PIN en una terminal compartida.
-- Soporta la llave foránea compuesta de pin_intentos: un intento solo se
-- puede referenciar junto con su propia sede, nunca con otra (mismo patrón
-- que usuarios.id_rol → roles del ticket 14).
ALTER TABLE usuarios ADD CONSTRAINT usuarios_sede_id_unico UNIQUE (sede_id, id);

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pin_hash text;
GRANT UPDATE (pin_hash) ON usuarios TO myrest_app;

-- Contador de intentos fallidos por (usuario, terminal), no solo por
-- usuario: así bloquear una terminal atacada no bloquea al mismo usuario
-- intentando desde otra terminal legítima, ni viceversa (criterio de
-- aceptación del ticket).
CREATE TABLE IF NOT EXISTS pin_intentos (
  sede_id uuid NOT NULL,
  id_usuario uuid NOT NULL,
  id_terminal text NOT NULL,
  intentos_fallidos int NOT NULL DEFAULT 0,
  bloqueado boolean NOT NULL DEFAULT false,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id_usuario, id_terminal),
  FOREIGN KEY (sede_id, id_usuario) REFERENCES usuarios (sede_id, id)
);

ALTER TABLE pin_intentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pin_intentos FORCE ROW LEVEL SECURITY;

CREATE POLICY pin_intentos_propia_sede ON pin_intentos
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);

REVOKE ALL ON pin_intentos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON pin_intentos TO myrest_app;
