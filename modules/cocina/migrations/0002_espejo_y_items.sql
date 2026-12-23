-- Ticket 36: Cocina — espejo de productos (combos) e ítems de cocina.

-- Espejo propio de Carta (igual que `productos_espejo` de Pedidos): Cocina
-- no consulta a Carta directamente (CLAUDE.md, regla 2), aprende qué
-- productos son combos y de qué componentes por `producto.creado`/
-- `producto.actualizado`.
CREATE TABLE IF NOT EXISTS productos_espejo_cocina (
  sede_id uuid NOT NULL,
  id_producto uuid NOT NULL,
  nombre text NOT NULL,
  id_categoria uuid NOT NULL,
  es_combo boolean NOT NULL DEFAULT false,
  componentes jsonb,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id, id_producto)
);

ALTER TABLE productos_espejo_cocina ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos_espejo_cocina FORCE ROW LEVEL SECURITY;
CREATE POLICY productos_espejo_cocina_propia_sede ON productos_espejo_cocina
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
-- myrest_worker (mismo rol del resto del pipeline de eventos), no
-- myrest_app: una sede nunca escribe aquí directamente.
CREATE POLICY productos_espejo_cocina_worker ON productos_espejo_cocina
  FOR ALL TO myrest_worker
  USING (true) WITH CHECK (true);
REVOKE ALL ON productos_espejo_cocina FROM PUBLIC;
GRANT SELECT ON productos_espejo_cocina TO myrest_app;
GRANT SELECT, INSERT, UPDATE ON productos_espejo_cocina TO myrest_worker;

-- Un ítem de cocina: una línea del pedido (o un componente de un combo)
-- asignada a una estación. Lo crea el trabajador al recibir
-- `pedido.confirmado`; lo actualiza la app cuando el cocinero toma el
-- ítem, lo marca listo (ticket 38) o despacho lo devuelve (ticket 39).
CREATE TABLE IF NOT EXISTS items_cocina (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  id_pedido uuid NOT NULL,
  id_producto uuid NOT NULL,
  nombre text NOT NULL,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  id_estacion uuid NOT NULL,
  estado text NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'en_preparacion', 'listo')),
  tomado_por uuid,
  tomado_en timestamptz,
  listo_por uuid,
  listo_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, id),
  FOREIGN KEY (sede_id, id_estacion) REFERENCES estaciones (sede_id, id)
);

ALTER TABLE items_cocina ENABLE ROW LEVEL SECURITY;
ALTER TABLE items_cocina FORCE ROW LEVEL SECURITY;
CREATE POLICY items_cocina_propia_sede ON items_cocina
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
CREATE POLICY items_cocina_worker ON items_cocina
  FOR ALL TO myrest_worker
  USING (true) WITH CHECK (true);
REVOKE ALL ON items_cocina FROM PUBLIC;
GRANT SELECT, UPDATE ON items_cocina TO myrest_app;
GRANT SELECT, INSERT, UPDATE ON items_cocina TO myrest_worker;
