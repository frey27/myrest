-- Ticket 23: Pedidos (docs/referencia/03-mvp-modulos-y-reglas.md, sección 5).
--
-- Pedidos es dueño de sus propias tablas (CLAUDE.md, regla 2): nunca
-- consulta ni importa las tablas o el código de Carta. Aprende nombre,
-- precio y disponibilidad de cada producto SOLO por los eventos
-- producto.creado/producto.actualizado/producto.agotado/producto.repuesto
-- (docs/referencia/04-catalogo-de-eventos.md), guardados aquí en un espejo
-- local de solo lectura para sus propios fines.
CREATE TABLE IF NOT EXISTS productos_espejo (
  sede_id uuid NOT NULL,
  id_producto uuid NOT NULL,
  nombre text NOT NULL,
  precio integer NOT NULL,
  disponible boolean NOT NULL DEFAULT true,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id, id_producto)
);

ALTER TABLE productos_espejo ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos_espejo FORCE ROW LEVEL SECURITY;
CREATE POLICY productos_espejo_propia_sede ON productos_espejo
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
-- El consumidor de eventos que mantiene este espejo corre con el rol
-- myrest_worker (mismo rol del resto del pipeline de eventos, ticket 08),
-- no con myrest_app: una sede nunca escribe aquí directamente.
CREATE POLICY productos_espejo_worker ON productos_espejo
  FOR ALL TO myrest_worker
  USING (true) WITH CHECK (true);
REVOKE ALL ON productos_espejo FROM PUBLIC;
GRANT SELECT ON productos_espejo TO myrest_app;
GRANT SELECT, INSERT, UPDATE ON productos_espejo TO myrest_worker;

-- Contador del número de pedido: correlativo por sede y por día (sección 5).
-- Simplificación conocida: "fecha" usa el día UTC del servidor, no el día
-- local de la sede (eso exigiría un espejo de zona_horaria desde
-- local.creado, fuera del alcance de este ticket).
CREATE TABLE IF NOT EXISTS pedido_contadores (
  sede_id uuid NOT NULL,
  fecha date NOT NULL,
  siguiente_numero integer NOT NULL DEFAULT 1,
  PRIMARY KEY (sede_id, fecha)
);

ALTER TABLE pedido_contadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_contadores FORCE ROW LEVEL SECURITY;
CREATE POLICY pedido_contadores_propia_sede ON pedido_contadores
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON pedido_contadores FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON pedido_contadores TO myrest_app;

-- estado solo admite 'borrador' en este ticket: confirmar (ticket 24) es
-- quien primero necesita un segundo valor ('enviado') y amplía este CHECK.
CREATE TABLE IF NOT EXISTS pedidos (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  numero integer NOT NULL,
  fecha date NOT NULL,
  canal text NOT NULL CHECK (canal IN ('salon', 'llevar', 'delivery')),
  mesa text,
  id_cliente uuid,
  id_usuario uuid NOT NULL,
  direccion text,
  zona text,
  telefono text,
  estado text NOT NULL DEFAULT 'borrador' CHECK (estado = 'borrador'),
  clave_idempotencia text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, fecha, numero),
  UNIQUE (sede_id, clave_idempotencia),
  UNIQUE (sede_id, id)
);

ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos FORCE ROW LEVEL SECURITY;
CREATE POLICY pedidos_propia_sede ON pedidos
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON pedidos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON pedidos TO myrest_app;

CREATE TABLE IF NOT EXISTS pedido_items (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  pedido_id uuid NOT NULL,
  id_producto uuid NOT NULL,
  nombre text NOT NULL,
  precio integer NOT NULL,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  nota text,
  FOREIGN KEY (sede_id, pedido_id) REFERENCES pedidos (sede_id, id)
);

ALTER TABLE pedido_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_items FORCE ROW LEVEL SECURITY;
CREATE POLICY pedido_items_propia_sede ON pedido_items
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON pedido_items FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON pedido_items TO myrest_app;
