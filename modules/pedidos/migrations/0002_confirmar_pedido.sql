-- Ticket 24: confirmar pedido y enviarlo a cocina
-- (docs/referencia/03-mvp-modulos-y-reglas.md, sección 5).

-- estado suma 'enviado' (antes solo 'borrador', ticket 23).
ALTER TABLE pedidos DROP CONSTRAINT pedidos_estado_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_estado_check CHECK (estado IN ('borrador', 'enviado'));

-- Totales calculados en el servidor al confirmar; nulos mientras el pedido
-- sigue en 'borrador'.
ALTER TABLE pedidos ADD COLUMN subtotal integer;
ALTER TABLE pedidos ADD COLUMN descuento integer;
ALTER TABLE pedidos ADD COLUMN total integer;

-- Parámetro "cuándo pasa a cocina" (sección 5, regla 2), propio de Pedidos
-- (nunca comparte tabla con los `parametros` de Identidad del ticket 18:
-- cada módulo es dueño de los suyos, CLAUDE.md regla 2). Solo este único
-- parámetro por ahora: no se construye un mecanismo genérico de
-- clave/valor para un solo valor conocido.
CREATE TABLE IF NOT EXISTS pedidos_parametros (
  sede_id uuid PRIMARY KEY,
  cuando_pasa_a_cocina text NOT NULL DEFAULT 'al_ordenar'
    CHECK (cuando_pasa_a_cocina IN ('al_ordenar', 'al_pagar', 'manual'))
);

ALTER TABLE pedidos_parametros ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos_parametros FORCE ROW LEVEL SECURITY;
CREATE POLICY pedidos_parametros_propia_sede ON pedidos_parametros
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON pedidos_parametros FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON pedidos_parametros TO myrest_app;
